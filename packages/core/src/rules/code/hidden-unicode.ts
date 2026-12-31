import { GENERATED, isVendored, SOURCE_FILE } from "../../lib/paths.js";
import { lineAt } from "../../lib/text.js";
import type { Finding, Rule } from "../../types.js";

const RULE_ID = "hidden-unicode";
const INSTRUCTIONS = /\.(md|mdc|mdx|txt|ya?ml|json|toml)$|(^|\/)\.(cursorrules|windsurfrules|clinerules)$/i;

/**
 * Characters that take up no space on screen. Attackers encode whole
 * programs in them ("GlassWorm"), or hide instructions for AI agents.
 *   zero-width + word joiner, variation selectors, tag characters
 */
// oxlint-disable-next-line no-misleading-character-class -- each one is listed on purpose
const INVISIBLE_RUN = /[\u200B-\u200D\u2060-\u2064\uFEFF\u3164\uFFA0\uFE00-\uFE0F\u{E0100}-\u{E01EF}\u{E0000}-\u{E007F}]{10,}/u;
/** 🏴 followed by tag letters is how the flags of England, Scotland and Wales are written. */
const FLAG_EMOJI = /\u{1F3F4}[\u{E0020}-\u{E007E}]{3,6}\u{E007F}/gu;
/** Right-to-left overrides that make code read differently from how it runs ("Trojan Source"). */
const BIDI = /[\u202A-\u202E\u2066-\u2069]/;

export const hiddenUnicodeRule: Rule = {
  id: RULE_ID,
  title: "Invisible characters",
  description: "Finds long runs of invisible characters and text-direction tricks in source code and AI instruction files.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!file.content || isVendored(file.path) || ctx.isFixture(file.path)) continue;
      const isSource = SOURCE_FILE.test(file.path);
      if (!isSource && !INSTRUCTIONS.test(file.path)) continue;

      const text = file.content.includes("\u{1F3F4}") ? file.content.replace(FLAG_EMOJI, (m) => "x".repeat(m.length)) : file.content;
      const run = INVISIBLE_RUN.exec(text);
      if (run) {
        const line = lineAt(text, run.index);
        findings.push({
          ruleId: RULE_ID,
          severity: isSource ? "dangerous" : "suspicious",
          trigger: isSource ? "run" : "agent",
          title: isSource ? "Invisible characters hide data in the code" : "Invisible characters hide text in this file",
          explanation:
            `Line ${line} of ${file.path} has ${[...run[0]].length} invisible characters in a row. ` +
            (isSource
              ? "You can't see them in an editor, but the program can read them, and attackers use them to hide a payload."
              : "You can't see them, but an AI agent that reads this file can."),
          recommendation: isSource ? "Do not run this project." : "Don't let an AI agent read this file until you have removed them.",
          file: file.path,
          line,
        });
      }

      if (!isSource || GENERATED.test(file.path)) continue;
      const bidi = BIDI.exec(text);
      // Minified libraries keep tables of these characters on very long lines.
      if (bidi && text.indexOf("\n", bidi.index) - text.lastIndexOf("\n", bidi.index) < 2000) {
        const line = lineAt(text, bidi.index);
        findings.push({
          ruleId: RULE_ID,
          severity: "suspicious",
          trigger: "run",
          title: "Text direction trick in source code",
          explanation: `Line ${line} of ${file.path} contains a hidden character that changes the reading direction, so the code can look different from what actually runs.`,
          recommendation: "Open the file in an editor that shows control characters and check this line.",
          file: file.path,
          line,
        });
      }
    }
    return findings;
  },
};
