import type { CommandReport, Verdict } from "@repo-safety/core";
import { h, type Child } from "./dom.js";
import { shortPath, STEPS, type Step } from "./steps.js";

export const HEADLINE: Record<Verdict, string> = {
  dangerous: "Don’t open this project",
  suspicious: "Look closer before you open this",
  clear: "No known traps found",
};

const COMMAND_HEADLINE: Record<Verdict, string> = {
  dangerous: "Don’t run this",
  suspicious: "Check this first",
  clear: "No known tricks",
};

export type Tone = Verdict | "plain";

/** The answer, in a solid block of its colour. */
export function verdictBlock(v: { tone: Tone; target?: string; headline: string; text?: string; reveal?: boolean }, ...actions: Child[]): HTMLElement {
  const buttons = actions.filter(Boolean);
  return h(
    "section",
    { class: v.reveal ? "verdict reveal" : "verdict", "data-verdict": v.tone },
    v.target && h("p", { class: "target", title: v.target }, v.target),
    h("h1", {}, v.headline),
    v.text && h("p", { class: "summary" }, v.text),
    buttons.length > 0 && h("div", { class: "actions" }, ...buttons),
  );
}

/** What each step would set off, drawn as items in an X-rayed bag. A red box is a detected trap. */
export function bag(steps: Step[], opts: { long?: boolean; maxPath?: number; onPick?: (step: Step) => void } = {}): HTMLElement {
  return h(
    "ol",
    { class: opts.long ? "bag long" : "bag", "aria-label": "What each step would set off" },
    ...steps.map((step) => {
      const names = STEPS.find((s) => s.trigger === step.trigger)!;
      const found = step.severity ? h("span", { class: "tag" }, count(step)) : undefined;
      const item = h("span", { class: "item" }, step.severity ? h("code", {}, step.file ? (opts.long ? step.file : shortPath(step.file, opts.maxPath)) : "this project") : "Nothing found", found);
      if (step.file) item.title = step.file;
      const row = h("li", { "data-severity": step.severity }, h("span", { class: "step" }, opts.long ? names.long : names.short));
      if (step.severity && opts.onPick) {
        const pick = h("button", { type: "button", class: "pick" }, item);
        pick.addEventListener("click", () => opts.onPick!(step));
        row.append(pick);
      } else row.append(item);
      return row;
    }),
  );
}

function count(step: Step): string {
  if (step.severity === "dangerous") return step.count === 1 ? "Trap" : `${step.count} traps`;
  return step.count === 1 ? "Check" : `${step.count} to check`;
}

/** Shown while a scan runs: parcels go under the beam and come out see-through. */
export function belt(target: string, headline = "Looking inside"): HTMLElement {
  const parcels = () => ["steel", "plant", "organic", "steel"].map((c) => h("i", { class: c }));
  return h(
    "section",
    { class: "scanning", role: "status" },
    h("p", { class: "target", title: target }, target),
    h("h1", {}, headline),
    h("p", { class: "summary" }, "Reading the files. Nothing in the project is run."),
    h("div", { class: "belt", "aria-hidden": "true" }, h("div", { class: "before" }, ...parcels()), h("div", { class: "after" }, ...parcels()), h("b")),
  );
}

/** The answer to a pasted command. */
export function commandAnswer(report: CommandReport, reveal = true): HTMLElement {
  // The headline already says what the first sentence of a warning says.
  const text = report.verdict === "clear" ? report.summary : report.summary.replace(/^[^.]*\.\s+/, "");
  const block = verdictBlock({ tone: report.verdict, headline: COMMAND_HEADLINE[report.verdict], text, reveal });
  if (report.reasons.length) block.append(h("p", { class: "lead" }, "This command:"), h("ul", { class: "reasons" }, ...report.reasons.map((r) => h("li", {}, r))));
  return block;
}

/** Tabs with arrow keys, as in the WAI-ARIA pattern. */
export function tabs(label: string, items: { id: string; label: string; panel: HTMLElement }[], selected = items[0]!.id): HTMLElement {
  const list = h("div", { class: "tabs", role: "tablist", "aria-label": label });
  const buttons = items.map((item) => {
    const tab = h("button", { type: "button", role: "tab", id: `tab-${item.id}`, "aria-controls": `panel-${item.id}` }, item.label);
    item.panel.id = `panel-${item.id}`;
    item.panel.setAttribute("aria-labelledby", tab.id);
    item.panel.setAttribute("role", "tabpanel");
    tab.addEventListener("click", () => show(item.id));
    return tab;
  });
  function show(id: string, focus = false) {
    items.forEach((item, i) => {
      const on = item.id === id;
      item.panel.hidden = !on;
      buttons[i]!.setAttribute("aria-selected", String(on));
      buttons[i]!.tabIndex = on ? 0 : -1;
      if (on && focus) buttons[i]!.focus();
    });
  }
  list.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const now = buttons.findIndex((b) => b.getAttribute("aria-selected") === "true");
    show(items[(now + step + items.length) % items.length]!.id, true);
  });
  list.append(...buttons);
  show(selected);
  return h("div", { class: "checker" }, list, ...items.map((i) => i.panel));
}

/** One labelled field with its button. `submit` returns a message to show when the text can't be used. */
export function checkForm(f: { label: string; placeholder: string; action: string; note: string; multiline?: boolean; submit: (text: string) => string | undefined }): HTMLFormElement {
  const id = `field-${f.action.replace(/\W+/g, "-").toLowerCase()}`;
  const attrs = { id, placeholder: f.placeholder, spellcheck: "false", autocomplete: "off" };
  const field = f.multiline ? h("textarea", { ...attrs, rows: "3" }) : h("input", { ...attrs, type: "text", inputmode: "url" });
  const message = h("p", { class: "message", role: "alert" });
  const form = h("form", { novalidate: "" }, h("label", { for: id }, f.label), h("div", { class: "field" }, field, h("button", { class: "primary" }, f.action)), message, h("p", { class: "note" }, f.note));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    message.textContent = f.submit(field.value.trim()) ?? "";
    if (message.textContent) field.focus();
  });
  return form;
}
