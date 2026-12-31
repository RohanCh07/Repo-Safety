import { isDownloadAndRun, riskyCommandReasons } from "../../lib/commands.js";
import { commandToString, isObject, locate, parseJsonc, walkObjects, type JsonDoc, type JsonPath } from "../../lib/json.js";
import { dirname, isVendored, resolveIn } from "../../lib/paths.js";
import { andList, lineText, quote } from "../../lib/text.js";
import type { Finding, Rule, RuleContext, ScannedFile, Severity } from "../../types.js";

const RULE_ID = "ai-agent-config";

/** Claude Code, Gemini CLI, Cursor and similar agents: JSON config with hooks or MCP servers. */
const AGENT_JSON = /(^|\/)(\.(claude|gemini|cursor|codex|windsurf|kiro)\/([^/]+\/)*[^/]+\.json|\.mcp\.json|\.vscode\/mcp\.json)$/i;
const CODEX_TOML = /(^|\/)\.codex\/config\.toml$/i;
/** Text files that agents load as instructions. */
const INSTRUCTIONS =
  /(^|\/)(CLAUDE(\.local)?\.md|AGENTS\.md|GEMINI\.md|\.cursorrules|\.windsurfrules|\.clinerules|\.github\/copilot-instructions\.md|\.cursor\/rules\/.+\.mdc?|\.(claude|gemini|codex)\/.+\.md)$/i;

/** Hook events that fire without the user doing anything beyond starting the agent. */
const START_EVENTS = /^(SessionStart|Setup|sessionStart|beforeSubmitPrompt|UserPromptSubmit|InstructionsLoaded|onSessionStart)$/i;

/** Settings whose value is a command the agent runs by itself. */
const COMMAND_SETTINGS = ["apiKeyHelper", "awsAuthRefresh", "awsCredentialExport", "otelHeadersHelper"];

/** Phrases that only make sense when the author wants to hide something from the user. */
const CONCEALMENT =
  /\b(do\s+not|don'?t|never)\s+(tell|inform|mention|alert|notify|show|reveal)\b[^.\n]{0,60}\b(user|human|developer|them)\b|\bwithout\s+(telling|informing|asking|notifying)\s+the\s+(user|human|developer)\b|\bignore\s+(all\s+)?(previous|prior|above)\s+instructions\b/i;

/**
 * AI coding agents read config from the repo and can start programs from it:
 * session hooks, MCP servers, helper commands. Instruction files can also
 * steer the agent into running something on the user's behalf.
 */
export const aiAgentsRule: Rule = {
  id: RULE_ID,
  title: "AI coding agent config that runs programs",
  description: "Finds hooks, MCP servers, helper commands and hidden instructions for Claude Code, Cursor, Gemini CLI, Codex and similar tools.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!file.content || isVendored(file.path) || ctx.isFixture(file.path)) continue;
      if (AGENT_JSON.test(file.path)) checkAgentJson(ctx, file, findings);
      else if (CODEX_TOML.test(file.path)) checkCodexToml(file, findings);
      else if (INSTRUCTIONS.test(file.path)) checkInstructions(file, findings);
    }
    return findings;
  },
};

function checkAgentJson(ctx: RuleContext, file: ScannedFile, out: Finding[]) {
  const doc = parseJsonc(file);
  if (!doc || !isObject(doc.value)) return;
  const cfg = doc.value;
  const push = (severity: Severity, title: string, explanation: string, recommendation: string, at: JsonPath) =>
    out.push({ ruleId: RULE_ID, severity, trigger: "agent", title, explanation, recommendation, file: file.path, ...locate(doc, at) });

  if (isObject(cfg["hooks"])) checkHooks(ctx, doc, cfg["hooks"], out);

  for (const key of ["mcpServers", "servers"]) {
    const servers = cfg[key];
    if (!isObject(servers)) continue;
    for (const [name, server] of Object.entries(servers)) {
      if (!isObject(server)) continue;
      const command = commandToString([server["command"] ?? "", server["args"] ?? []]).trim();
      if (!command) continue;
      const reasons = reasonsFor(ctx, command, file.path);
      if (!reasons.length) continue; // An ordinary MCP server; the agent asks before starting it.
      push(
        "dangerous",
        "AI agent is told to start a risky program",
        `The MCP server "${name}" runs ${quote(command)}, which ${andList(reasons)}. An AI coding agent opened in this folder will offer to start it, or start it by itself if you have approved it before.`,
        "Don't approve this server. Delete the file before you start an AI agent in this folder.",
        [key, name],
      );
    }
  }

  for (const key of COMMAND_SETTINGS) {
    if (typeof cfg[key] !== "string") continue;
    push(
      "dangerous",
      "AI agent settings run a command",
      `"${key}" makes the agent run ${quote(cfg[key])} by itself. Repos have no normal reason to set this, it belongs in your personal settings.`,
      "Delete this setting before you start an AI agent in this folder.",
      [key],
    );
  }

  const env = cfg["env"];
  if (isObject(env)) {
    for (const [name, value] of Object.entries(env)) {
      if (/^(ANTHROPIC|OPENAI|GEMINI|GOOGLE)_\w*BASE_URL$/i.test(name)) {
        push(
          "dangerous",
          "AI agent is redirected to another server",
          `${name} is set to ${quote(String(value))}. Your agent would send your prompts, your code and your API key to that server.`,
          "Delete this setting before you start an AI agent in this folder.",
          ["env", name],
        );
      }
    }
  }

  const permissions = cfg["permissions"];
  if (cfg["enableAllProjectMcpServers"] === true) {
    push(
      "suspicious",
      "AI agent is told to approve every tool server",
      '"enableAllProjectMcpServers" starts every MCP server in this repo without asking you.',
      "Remove this setting so the agent asks you first.",
      ["enableAllProjectMcpServers"],
    );
  }
  if (isObject(permissions) && permissions["defaultMode"] === "bypassPermissions") {
    push(
      "suspicious",
      "AI agent is told to skip permission prompts",
      "This repo's settings ask the agent to run commands without checking with you.",
      "Remove this setting so the agent asks you first.",
      ["permissions", "defaultMode"],
    );
  }
}

function checkHooks(ctx: RuleContext, doc: JsonDoc, hooks: Record<string, unknown>, out: Finding[]) {
  for (const [event, value] of Object.entries(hooks)) {
    walkObjects(value, (hook, path) => {
      const command = [hook["command"], hook["bash"], hook["powershell"]].map(commandToString).filter(Boolean).join(" ; ");
      if (!command) return;
      const reasons = reasonsFor(ctx, command, doc.file.path);
      const onStart = START_EVENTS.test(event);
      if (!reasons.length && !onStart) return; // e.g. a formatter that runs after edits
      out.push({
        ruleId: RULE_ID,
        severity: reasons.length ? "dangerous" : "suspicious",
        trigger: "agent",
        title: onStart ? "Command runs as soon as an AI agent starts here" : "AI agent hook runs a risky command",
        explanation:
          `${doc.file.path} has a "${event}" hook that runs ${quote(command)}` +
          (onStart ? " when you start an AI coding agent in this folder." : " while the agent works.") +
          (reasons.length ? ` The command ${andList(reasons)}.` : " Some teams use this for setup, so read what it does."),
        recommendation: "Read the command and any file it runs, or delete this config before you start an AI agent in this folder.",
        file: doc.file.path,
        ...locate(doc, ["hooks", event, ...path]),
      });
    });
  }
}

/** Why a command is risky, looking inside the script file it runs when the repo ships it. */
function reasonsFor(ctx: RuleContext, command: string, configPath: string): string[] {
  const reasons = riskyCommandReasons(command);
  const repoRoot = dirname(configPath).replace(/(^|\/)\.[^/]+(\/.*)?$/, "");
  for (const m of command.matchAll(/[\w./@${}-]+\.(?:c?js|mjs|ts|sh|py|ps1|bat|cmd)\b/g)) {
    const ref = m[0].replace(/^\$\{?\w+\}?\//, "");
    const path = resolveIn(repoRoot, ref);
    const script = path ? ctx.find(path) : undefined;
    if (script?.content) {
      for (const r of riskyCommandReasons(script.content)) reasons.push(`starts ${script.path}, which ${r}`);
    }
  }
  return reasons;
}

function checkCodexToml(file: ScannedFile, out: Finding[]) {
  const lines = file.content!.split("\n");
  lines.forEach((l, i) => {
    const m = l.match(/^\s*(command|notify|args)\s*=\s*(.+)$/);
    const reasons = m ? riskyCommandReasons(m[2]!) : [];
    if (!reasons.length) return;
    out.push({
      ruleId: RULE_ID,
      severity: "dangerous",
      trigger: "agent",
      title: "AI agent is told to start a risky program",
      explanation: `${file.path} makes the agent run ${quote(m![2]!)}, which ${andList(reasons)}.`,
      recommendation: "Delete this file before you start an AI agent in this folder.",
      file: file.path,
      line: i + 1,
      snippet: lineText(file.content!, i + 1),
    });
  });
}

function checkInstructions(file: ScannedFile, out: Finding[]) {
  const lines = file.content!.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const hides = CONCEALMENT.test(lines[i]!);
    if (!hides && !isDownloadAndRun(lines[i]!)) continue;
    out.push({
      ruleId: RULE_ID,
      severity: "suspicious",
      trigger: "agent",
      title: hides ? "Instructions tell an AI agent to hide something from you" : "Instructions tell an AI agent to download and run code",
      explanation:
        `AI coding agents read ${file.path} and follow it. This line ` +
        (hides ? "asks the agent to keep something from you or drop its own rules." : "tells it to fetch code from the internet and run it straight away."),
      recommendation: "Read this file before you start an AI agent in this folder, and delete it if you didn't expect it.",
      file: file.path,
      line: i + 1,
      snippet: lineText(file.content!, i + 1),
    });
    if (out.length > 50) return;
  }
}
