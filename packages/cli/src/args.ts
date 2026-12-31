import { parseArgs } from "node:util";

export type Format = "text" | "json" | "sarif" | "markdown";
export type FailOn = "suspicious" | "dangerous" | "never";

export type Command =
  | { kind: "scan"; target: string; format: Format; output?: string; failOn: FailOn; online?: boolean; color: boolean }
  | { kind: "command"; command: string; format: "text" | "json"; color: boolean }
  | { kind: "mcp" }
  | { kind: "version" }
  | { kind: "help"; error?: string };

export const USAGE = `Check a project for traps that run code on your computer. Nothing in it is executed.

Usage
  repo-safety <link, folder or zip>       Scan a repo link, a folder or a ZIP
  repo-safety command "<command>"         Explain a terminal command before you paste it
  repo-safety mcp                         Let AI coding agents use these checks (MCP server)

Options
  --format <text|json|sarif|markdown>     Output format (default: text)
  --output <file>                         Write the report to a file
  --fail-on <suspicious|dangerous|never>  When to exit with an error code (default: suspicious)
  --online / --offline                    Look dependencies up on npm and PyPI, or don't.
                                          Default: online for links, offline for folders and ZIPs
  --no-color, --version, --help

Exit codes
  0 no known traps found, 1 suspicious, 2 dangerous, 3 error or rejected input

GITHUB_TOKEN is used for GitHub links when it is set.`;

const FORMATS = ["text", "json", "sarif", "markdown"];
const FAIL_ON = ["suspicious", "dangerous", "never"];

export function parseCommand(argv: string[]): Command {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        format: { type: "string", default: "text" },
        json: { type: "boolean" },
        output: { type: "string", short: "o" },
        "fail-on": { type: "string", default: "suspicious" },
        online: { type: "boolean" },
        offline: { type: "boolean" },
        "no-color": { type: "boolean" },
        version: { type: "boolean", short: "v" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (err) {
    return { kind: "help", error: (err as Error).message };
  }
  const { values, positionals } = parsed;
  if (values.version) return { kind: "version" };
  if (values.help || positionals.length === 0) return { kind: "help" };

  const format = values.json ? "json" : values.format;
  if (!FORMATS.includes(format)) return { kind: "help", error: `Unknown format "${format}".` };
  if (!FAIL_ON.includes(values["fail-on"])) return { kind: "help", error: `Unknown --fail-on value "${values["fail-on"]}".` };
  const color = !values["no-color"];

  const [first, ...rest] = positionals as [string, ...string[]];
  if (first === "mcp" && rest.length === 0) return { kind: "mcp" };
  if (first === "command") {
    if (rest.length === 0) return { kind: "help", error: 'Put the command in quotes: repo-safety command "curl ... | sh"' };
    return { kind: "command", command: rest.join(" "), format: format === "json" ? "json" : "text", color };
  }
  const target = first === "scan" ? rest[0] : first;
  if (!target) return { kind: "help", error: "Say what to scan: a repo link, a folder or a ZIP." };
  return {
    kind: "scan",
    target,
    format: format as Format,
    failOn: values["fail-on"] as FailOn,
    color,
    ...(values.output ? { output: values.output } : {}),
    ...(values.offline ? { online: false } : values.online ? { online: true } : {}),
  };
}
