import type { Finding, SafeStep, Severity } from "@repo-safety/core";
import { bag, belt, button, commandAnswer, h, HEADLINE, prose, STEPS, verdictBlock } from "@repo-safety/ui";
import type { ReportView, ShownReport, ToReport } from "../protocol.js";
import { listen, send } from "./host.js";

const LABEL: Record<Severity, string> = { dangerous: "Trap", suspicious: "Worth checking", info: "Good to know" };
const main = document.getElementById("main")!;
let last: ReportView["kind"] | undefined;

function render(view: ReportView): Node[] {
  switch (view.kind) {
    case "scanning":
      return [belt(view.target)];
    case "error":
      return [verdictBlock({ tone: "plain", target: view.target, headline: "The check didn’t finish", text: view.message })];
    case "command":
      return [commandAnswer(view.report), h("section", { class: "checked-command" }, h("h2", {}, "The command"), h("pre", { tabindex: "0" }, h("code", {}, view.report.command)))];
    case "scan":
      return view.reports.flatMap((shown, i) => report(shown, i));
  }
}

function report(shown: ShownReport, index: number): Node[] {
  const r = shown.report;
  const facts = [
    r.origin?.commit && `Commit ${r.origin.commit.slice(0, 10)}`,
    `${r.stats.filesRead.toLocaleString()} of ${r.stats.filesSeen.toLocaleString()} files read`,
    r.verdict !== "clear" && `Risk ${r.score} of 100`,
  ].filter((f): f is string => Boolean(f));
  const block = verdictBlock({ tone: r.verdict, target: r.target, headline: shown.canOpen && r.verdict === "dangerous" ? "This folder has traps" : HEADLINE[r.verdict], text: r.summary, reveal: last === "scanning" });
  block.append(h("ul", { class: "facts" }, ...facts.map((f) => h("li", {}, f))));
  const byStep = [...STEPS.map((s) => ({ trigger: s.trigger as string | undefined, title: s.long })), { trigger: undefined, title: "Other things we noticed" }];
  const items = r.findings.map((finding, i) => ({ finding, i }));
  const groups = byStep.map((g) => ({ ...g, items: items.filter((x) => x.finding.trigger === g.trigger) })).filter((g) => g.items.length);
  const id = (trigger?: string) => `r${index}-${trigger ?? "other"}`;
  return [
    block,
    h(
      "section",
      { class: "inside" },
      h("h2", {}, "What each step would set off"),
      bag(shown.steps, { long: true, onPick: (s) => document.getElementById(id(s.trigger))?.scrollIntoView({ behavior: "smooth" }) }),
    ),
    ...(groups.length ? [h("section", { class: "findings" }, h("h2", {}, "What we found"), ...groups.map((g) => h("section", { class: "group", id: id(g.trigger) }, h("h3", {}, g.title), h("div", {}, ...g.items.map((x) => found(x.finding, x.i, index, shown.canOpen))))))] : []),
    h("section", { class: "safe-open" }, h("h2", {}, r.verdict === "dangerous" ? "If you still have to look at it" : "Open it carefully"), h("ol", {}, ...shown.safeOpen.map((s, i) => safeStep(s, i, index)))),
    h("p", { class: "footnote" }, `${r.disclaimer} Checked with version ${r.tool.version}.`),
  ];
}

function found(f: Finding, i: number, report: number, canOpen: boolean): Node {
  const place = f.file && `${f.file}${f.line ? `, line ${f.line}` : ""}`;
  const open = canOpen || f.url?.startsWith("https://");
  return h(
    "article",
    { class: "finding", "data-severity": f.severity },
    h("h4", {}, h("span", { class: "severity" }, LABEL[f.severity]), f.title),
    place && (open ? button(place, () => send({ type: "open", report, finding: i }), "link place") : h("p", { class: "place" }, place)),
    f.snippet && h("pre", { tabindex: "0" }, h("code", {}, f.snippet)),
    h("p", {}, ...prose(f.explanation)),
    f.recommendation && h("p", { class: "todo" }, h("strong", {}, "What to do: "), ...prose(f.recommendation)),
  );
}

function safeStep(s: SafeStep, step: number, report: number): Node {
  const copy = button("Copy command", () => {
    send({ type: "copy", report, step });
    copy.textContent = "Copied";
    setTimeout(() => (copy.textContent = "Copy command"), 2000);
  });
  return h(
    "li",
    {},
    h("h3", {}, s.title),
    h("p", {}, ...prose(s.detail)),
    s.url?.startsWith("https://") && button("Open in the browser", () => send({ type: "step", report, step }), "link"),
    s.command && h("pre", { tabindex: "0" }, h("code", {}, s.command)),
    s.command && copy,
  );
}

listen<ToReport>(({ view }) => {
  main.replaceChildren(...render(view));
  if (last === "scanning") scrollTo(0, 0);
  last = view.kind;
});
