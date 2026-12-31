#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { checkCommand, formatCommandText, formatMarkdown, formatText, IngestError, toSarif, VERSION, type ScanReport, type Verdict } from "@repo-safety/core";
import { scanTarget } from "@repo-safety/remote";
import { parseCommand, USAGE, type FailOn, type Format } from "./args.js";

const EXIT: Record<Verdict, number> = { clear: 0, suspicious: 1, dangerous: 2 };
const ERROR = 3;

async function main(): Promise<number> {
  const cmd = parseCommand(process.argv.slice(2));
  switch (cmd.kind) {
    case "version":
      console.log(VERSION);
      return 0;
    case "help":
      if (cmd.error) console.error(`${cmd.error}\n`);
      (cmd.error ? console.error : console.log)(USAGE);
      return cmd.error ? ERROR : 0;
    case "mcp":
      await (await import("./mcp.js")).serveMcp();
      return 0;
    case "command": {
      const report = checkCommand(cmd.command);
      console.log(cmd.format === "json" ? JSON.stringify(report, null, 2) : formatCommandText(report, { color: cmd.color && process.stdout.isTTY }));
      return EXIT[report.verdict];
    }
    case "scan": {
      const report = await scanTarget(cmd.target, { online: cmd.online, githubToken: process.env["GITHUB_TOKEN"] });
      const text = render(report, cmd.format, cmd.color && process.stdout.isTTY && !cmd.output);
      if (cmd.output) {
        await writeFile(cmd.output, `${text}\n`);
        console.log(`${report.summary} Report saved to ${cmd.output}.`);
      } else console.log(text);
      return exitCode(report.verdict, cmd.failOn);
    }
  }
}

function render(report: ScanReport, format: Format, color: boolean): string {
  switch (format) {
    case "json":
      return JSON.stringify(report, null, 2);
    case "sarif":
      return JSON.stringify(toSarif(report), null, 2);
    case "markdown":
      return formatMarkdown(report);
    default:
      return formatText(report, { color });
  }
}

function exitCode(verdict: Verdict, failOn: FailOn): number {
  if (failOn === "never" || (failOn === "dangerous" && verdict === "suspicious")) return 0;
  return EXIT[verdict];
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (err: Error) => {
    console.error(err instanceof IngestError ? `Rejected: ${err.message} Treat this project as unsafe.` : `Error: ${err.message}`);
    process.exitCode = ERROR;
  },
);
