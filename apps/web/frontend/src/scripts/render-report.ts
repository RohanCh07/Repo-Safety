import type { Finding, SafeStep, ScanReport, Severity, Trigger, Verdict } from "@repo-safety/core";
import type { Scan } from "./api.js";
import { h, prose } from "./dom.js";

const HEADLINE: Record<Verdict, string> = {
  dangerous: "Don’t open this project",
  suspicious: "Look closer before you open this",
  clear: "No known traps found",
};
const LABEL: Record<Severity, string> = { dangerous: "Trap", suspicious: "Worth checking", info: "Good to know" };

/** In the order people do them. The words match the landing page. */
const STEPS: [Trigger, string][] = [
  ["open", "Open the folder in an editor"],
  ["agent", "Start an AI coding agent in it"],
  ["git", "Use git"],
  ["install", "Install the packages"],
  ["build", "Run its build or setup scripts"],
  ["run", "Start the app or its tests"],
];

export interface ReportActions {
  example: boolean;
  again: () => Promise<void>;
}

export function renderReport(scan: Scan, actions: ReportActions): Node[] {
  const report = scan.report!;
  return [verdict(scan, report, actions), timeline(report), ...findings(report), safeOpen(scan.safeOpen ?? [], report.verdict), footnote(report)];
}

function verdict(scan: Scan, r: ScanReport, actions: ReportActions): Node {
  const commit = r.origin?.commit;
  const facts = [
    commit && `Commit ${commit.slice(0, 10)}`,
    scan.createdAt && `Checked ${new Date(scan.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`,
    `${r.stats.filesRead.toLocaleString()} of ${r.stats.filesSeen.toLocaleString()} files read`,
    r.verdict !== "clear" && `Risk ${r.score} of 100`,
  ].filter((f): f is string => Boolean(f));
  return h(
    "section",
    { class: "verdict", "data-verdict": r.verdict },
    actions.example && h("p", { class: "example-note" }, "This is an example. The project is made up, the report is real."),
    h("p", { class: "target" }, r.target),
    h("h1", {}, HEADLINE[r.verdict]),
    h("p", { class: "summary" }, r.summary),
    h("ul", { class: "facts" }, ...facts.map((f) => h("li", {}, f))),
    h("div", { class: "actions" }, shareButton(r), actions.example ? h("a", { class: "button", href: "/" }, "Check your own") : r.origin ? againButton(actions.again) : h("a", { class: "button", href: "/" }, "Check another")),
  );
}

function shareButton(r: ScanReport): HTMLButtonElement {
  const canShare = typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches;
  const button = h("button", { type: "button", class: "button" }, canShare ? "Share report" : "Copy link");
  button.addEventListener("click", async () => {
    if (canShare) await navigator.share({ title: `${HEADLINE[r.verdict]}: ${r.target}`, url: location.href }).catch(() => undefined);
    else await copy(button, location.href, "Link copied");
  });
  return button;
}

function againButton(again: () => Promise<void>): HTMLButtonElement {
  const button = h("button", { type: "button", class: "button" }, "Check latest version");
  button.addEventListener("click", async () => {
    button.disabled = true;
    await again().catch((err: Error) => (button.textContent = err.message));
    button.disabled = false;
  });
  return button;
}

async function copy(button: HTMLButtonElement, text: string, done: string) {
  const label = button.textContent;
  button.textContent = await navigator.clipboard.writeText(text).then(
    () => done,
    () => "Copying was blocked",
  );
  setTimeout(() => (button.textContent = label), 2000);
}

function timeline(r: ScanReport): Node {
  const rows = STEPS.map(([trigger, action]) => {
    const hit = r.timeline.find((t) => t.trigger === trigger);
    if (!hit) return h("li", {}, h("span", { class: "step" }, action), h("span", { class: "outcome" }, "Nothing found"));
    const what = hit.severity === "dangerous" ? `Sets off ${count(hit.count, "trap", "traps")}` : `${count(hit.count, "thing", "things")} to check`;
    return h("li", { "data-severity": hit.severity }, h("span", { class: "step" }, action), h("span", { class: "outcome" }, h("a", { href: `#${trigger}` }, what)));
  });
  return h("section", { class: "timeline" }, h("h2", {}, "What each step would set off"), h("ol", {}, ...rows));
}

function findings(r: ScanReport): Node[] {
  if (!r.findings.length) return [];
  const groups = [...STEPS, [undefined, "Other things we noticed"] as const]
    .map(([trigger, title]) => ({ trigger, title, items: r.findings.filter((f) => f.trigger === trigger && (trigger ? f.severity !== "info" : true)) }))
    .concat({ trigger: undefined, title: "Good to know", items: r.findings.filter((f) => f.trigger && f.severity === "info") })
    .filter((g) => g.items.length);
  return [
    h(
      "section",
      { class: "findings" },
      h("h2", {}, "What we found"),
      ...groups.map((g) => h("section", { ...(g.trigger ? { id: g.trigger } : {}), class: "group" }, h("h3", {}, g.title), h("div", {}, ...g.items.map(finding)))),
    ),
  ];
}

function finding(f: Finding): Node {
  const place = f.file ? `${f.file}${f.line ? `, line ${f.line}` : ""}` : "";
  return h(
    "article",
    { class: "finding", "data-severity": f.severity },
    h("p", { class: "severity" }, LABEL[f.severity]),
    h("h4", {}, f.title),
    place && h("p", { class: "place" }, f.url && f.url.startsWith("https://") ? h("a", { href: f.url, rel: "noopener noreferrer", target: "_blank" }, place) : place),
    f.snippet && h("pre", { tabindex: "0" }, h("code", {}, f.snippet)),
    h("p", {}, ...prose(f.explanation)),
    f.recommendation && h("p", { class: "todo" }, h("strong", {}, "What to do: "), ...prose(f.recommendation)),
  );
}

function safeOpen(steps: SafeStep[], verdictNow: Verdict): Node {
  return h(
    "section",
    { class: "safe-open" },
    h("h2", {}, verdictNow === "dangerous" ? "If you still have to look at it" : "Open it carefully"),
    h("ol", {}, ...steps.map((s) => h("li", {}, h("h3", {}, s.title), h("p", {}, s.detail), s.url && s.url.startsWith("https://") && h("p", {}, h("a", { href: s.url, rel: "noopener noreferrer", target: "_blank" }, "Open in the browser")), s.command && commandBox(s.command)))),
    h("p", {}, "Already opened or installed it? ", h("a", { href: "/#ran-it" }, "Do these five things now")),
  );
}

function commandBox(command: string): Node {
  const button = h("button", { type: "button", class: "button" }, "Copy command");
  button.addEventListener("click", () => void copy(button, command, "Copied"));
  return h("div", { class: "command" }, h("pre", { tabindex: "0" }, h("code", {}, command)), button);
}

function footnote(r: ScanReport): Node {
  return h("p", { class: "footnote" }, `${r.disclaimer} Checked with version ${r.tool.version}.`);
}

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
