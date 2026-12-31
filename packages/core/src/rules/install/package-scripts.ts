import { riskyCommandReasons, strongRiskReasons } from "../../lib/commands.js";
import { isObject, locate, parseJsonc } from "../../lib/json.js";
import { dirname, isVendored, resolveIn } from "../../lib/paths.js";
import { andList, quote } from "../../lib/text.js";
import type { Finding, Rule, RuleContext, ScannedFile } from "../../types.js";

const RULE_ID = "npm-lifecycle-script";

/** Scripts npm, yarn and pnpm run by themselves during `install`. */
const NPM_HOOKS = ["preinstall", "install", "postinstall", "preprepare", "prepare", "postprepare", "pnpm:devPreinstall"];
/** Scripts Composer (PHP) runs by itself during `composer install`. */
const COMPOSER_HOOKS = ["pre-install-cmd", "post-install-cmd", "pre-update-cmd", "post-update-cmd", "pre-autoload-dump", "post-autoload-dump", "post-root-package-install", "post-create-project-cmd"];

/** Common, harmless install-time scripts that should not raise alarms. */
const KNOWN_BENIGN =
  /^\s*(husky(\s+install)?|husky\s+\S+|patch-package(\s+--?[\w-]+(\s+\w+)?)*|opencollective(-postinstall)?(\s+postinstall)?|node-gyp\s+rebuild|node-gyp-build|node-pre-gyp\s+install\s+--fallback-to-build|prebuild-install(\s|$)|tsc(\s|$)|(npm|pnpm|yarn)\s+(run\s+)?build|npx\s+only-allow\s+[\w-]+|ngcc|lefthook\s+install|simple-git-hooks|is-ci\s*\|\|\s*husky(\s+install)?|svelte-kit\s+sync|nuxt\s+prepare|panda\s+codegen|prisma\s+generate)\s*$/i;

/**
 * Lifecycle scripts run automatically on `npm install`. They are common in
 * legit projects, so they are "suspicious" on their own and "dangerous" when
 * the command, a script it calls, or the file it runs downloads, decodes or
 * hides code.
 */
export const packageScriptsRule: Rule = {
  id: RULE_ID,
  title: "Package install scripts",
  description: "Finds package.json and composer.json scripts that run automatically on install, and other scripts with risky commands.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      const isNpm = /(^|\/)package\.json$/i.test(file.path);
      const isComposer = /(^|\/)composer\.json$/i.test(file.path);
      if ((!isNpm && !isComposer) || isVendored(file.path) || ctx.isFixture(file.path)) continue;
      const doc = parseJsonc(file);
      if (!doc || !isObject(doc.value) || !isObject(doc.value["scripts"])) continue;
      const scripts = doc.value["scripts"];
      const hooks = isNpm ? NPM_HOOKS : COMPOSER_HOOKS;
      const tool = isNpm ? "npm install" : "composer install";

      for (const [name, raw] of Object.entries(scripts)) {
        const command = Array.isArray(raw) ? raw.filter((c) => typeof c === "string").join(" && ") : raw;
        if (typeof command !== "string" || !command.trim()) continue;
        const where = locate(doc, ["scripts", name]);

        if (hooks.includes(name)) {
          const chain = expand(command, scripts, dirname(file.path), ctx);
          const reasons = riskyCommandReasons(chain.commands.join("\n"));
          const fileReasons = chain.files.flatMap((f) => riskyCommandReasons(f.content ?? "").map((r) => ({ path: f.path, r })));
          if (!reasons.length && !fileReasons.length && (KNOWN_BENIGN.test(command) || !isNpm)) continue;
          const dangerous = reasons.length > 0 || fileReasons.length > 0;
          findings.push({
            ruleId: RULE_ID,
            severity: dangerous ? "dangerous" : "suspicious",
            trigger: "install",
            title: dangerous ? "Install script runs a risky command" : `Script runs automatically on ${tool}`,
            explanation:
              `The "${name}" script runs ${quote(command)} automatically when you run ${tool}${isNpm ? " (or yarn / pnpm install)" : ""}.` +
              (chain.commands.length > 1 ? ` That in turn runs ${chain.commands.slice(1, 4).map((c) => quote(c)).join(" and ")}.` : "") +
              (reasons.length ? ` The command ${andList(reasons)}.` : "") +
              (fileReasons.length ? ` The file it runs, ${fileReasons[0]!.path}, ${andList([...new Set(fileReasons.map((f) => f.r))])}.` : "") +
              (dangerous ? "" : " Many real projects have install scripts, so check what it does rather than panicking."),
            recommendation: isNpm
              ? "Install with `npm install --ignore-scripts`, or read the script and any file it runs first."
              : "Install with `composer install --no-scripts`, or read the script and any file it runs first.",
            file: file.path,
            ...where,
          });
          continue;
        }

        const reasons = strongRiskReasons(command);
        if (!reasons.length) continue;
        findings.push({
          ruleId: RULE_ID,
          severity: "suspicious",
          trigger: "build",
          title: `${isNpm ? "npm" : "Composer"} script runs a risky command`,
          explanation:
            `The "${name}" script runs ${quote(command)}, which ${andList(reasons)}. ` +
            `It only runs when someone starts it by hand, but take-home tests usually tell you to do exactly that.`,
          recommendation: "Read what this script does before running it.",
          file: file.path,
          ...where,
        });
      }
    }
    return findings;
  },
};

/**
 * Everything a script leads to: "postinstall": "npm run setup" is only as
 * harmless as "setup", and `node x.js` is only as harmless as x.js.
 */
function expand(command: string, scripts: Record<string, unknown>, dir: string, ctx: RuleContext) {
  const commands: string[] = [];
  const files = new Map<string, ScannedFile>();
  const seen = new Set<string>();
  const queue = [command];
  while (queue.length && commands.length < 20) {
    const cmd = queue.shift()!;
    commands.push(cmd);
    for (const f of referencedFiles(cmd, dir, ctx)) files.set(f.path, f);
    for (const m of cmd.matchAll(/(?:\b(?:npm|pnpm|yarn|bun)\s+(?:run(?:-script)?\s+)?(?:-\S+\s+)*|(?:^|\s)@)([\w:.-]+)/g)) {
      for (const name of [`pre${m[1]}`, m[1]!, `post${m[1]}`]) {
        const next = scripts[name];
        if (typeof next !== "string" || seen.has(name)) continue;
        seen.add(name);
        queue.push(next);
      }
    }
  }
  return { commands, files: [...files.values()] };
}

/** Files that ship with the repo and are started by a command such as `node scripts/setup`. */
function referencedFiles(command: string, dir: string, ctx: RuleContext): ScannedFile[] {
  const out: ScannedFile[] = [];
  const add = (ref: string) => {
    const base = resolveIn(dir, ref);
    if (base === undefined) return;
    for (const candidate of [base, `${base}.js`, `${base}.cjs`, `${base}.mjs`, `${base}.ts`, `${base}/index.js`]) {
      const hit = ctx.find(candidate);
      if (hit?.content !== undefined) return void out.push(hit);
    }
  };
  for (const m of command.matchAll(/\b(?:node|bun|deno\s+run|tsx|ts-node|sh|bash|zsh|python3?|php|ruby|perl)\s+(?:--?\S+\s+)*["']?([\w./@\\-]+)["']?/g)) add(m[1]!);
  for (const m of command.matchAll(/(?:^|[\s;&|"'])(\.{1,2}\/[\w./@-]+)/g)) add(m[1]!);
  return out;
}
