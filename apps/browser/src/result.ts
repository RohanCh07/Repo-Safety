import { bag, belt, button, h, HEADLINE, verdictBlock } from "@repo-safety/ui";
import type { BadgeState } from "./shared.js";

export interface ResultActions {
  check: () => void;
  options: () => void;
  /** Play the entrance. Only right after a scan, not every time the panel opens. */
  reveal?: boolean;
}

/** The answer for one repo. The toolbar popup and the panel on the page both show this. */
export function renderResult(name: string, state: BadgeState, actions: ResultActions): Node[] {
  const { verdict, reportUrl } = state;
  if (verdict === "scanning") return [belt(name)];
  if (verdict === "ask") {
    return [
      verdictBlock(
        { tone: "plain", target: name, headline: "Check this repo", text: "This sends its address to your Repo-Safety server. Only public repos can be checked." },
        button("Check repo", actions.check, "primary"),
      ),
    ];
  }
  if (verdict === "error") {
    return [
      verdictBlock(
        { tone: "plain", target: name, headline: "Couldn’t check this repo", text: state.error ?? "The Repo-Safety server didn’t answer." },
        button("Try again", actions.check, "button strong"),
        button("Options", actions.options),
      ),
    ];
  }
  const text = verdict === "clear" ? "This lowers the risk. It can’t guarantee that the project is safe." : state.summary;
  const report = reportUrl && h("a", { class: "button strong", href: reportUrl, target: "_blank", rel: "noopener" }, "Open full report");
  return [
    verdictBlock({ tone: verdict, target: name, headline: HEADLINE[verdict], ...(text ? { text } : {}), reveal: actions.reveal ?? false }, report),
    ...(state.steps ? [bag(state.steps)] : []),
    ...(state.commit ? [h("p", { class: "checked" }, "Checked at commit ", h("code", {}, state.commit.slice(0, 7)))] : []),
  ];
}
