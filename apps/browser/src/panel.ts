import { h, mark } from "@repo-safety/ui";
import uiCss from "@repo-safety/ui/ui.css";
import { renderResult } from "./result.js";
import type { BadgeState, Message } from "./shared.js";
import panelCss from "./styles/panel.css";

/** The panel under the badge. It lives in a shadow root, so the page's styles and ours stay apart. */
export class Panel {
  private host?: HTMLElement;
  private body?: HTMLElement;
  private shown?: BadgeState["verdict"];

  constructor(
    private readonly name: string,
    private readonly badge: HTMLElement,
    private readonly check: () => void,
  ) {}

  get open(): boolean {
    return Boolean(this.host?.isConnected);
  }

  toggle(state: BadgeState) {
    if (this.open) this.close();
    else this.show(state);
  }

  /** Show a newer state, if the panel is open. */
  update(state: BadgeState) {
    if (!this.body || !this.open) return;
    const reveal = this.shown === "scanning";
    this.shown = state.verdict;
    this.body.replaceChildren(...renderResult(this.name, state, { check: this.check, options: () => void chrome.runtime.sendMessage<Message>({ type: "options" }), reveal }));
    this.place();
  }

  close() {
    if (!this.open) return;
    const hadFocus = document.activeElement === this.host;
    this.host!.remove();
    this.badge.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", this.onOutside, true);
    document.removeEventListener("keydown", this.onKey, true);
    removeEventListener("resize", this.place);
    if (hadFocus) this.badge.focus();
  }

  private show(state: BadgeState) {
    void loadFont();
    this.host = document.createElement("div");
    const root = this.host.attachShadow({ mode: "closed" });
    const close = h("button", { type: "button", class: "close", "aria-label": "Close" });
    close.addEventListener("click", () => this.close());
    this.body = h("div");
    const dialog = h(
      "div",
      { class: `rs panel${isDark() ? " dark" : ""}`, role: "dialog", "aria-label": "Repo-Safety", tabindex: "-1" },
      h("header", {}, h("span", { class: "brand" }, mark(), "Repo-Safety"), close),
      this.body,
    );
    root.append(h("style", {}, uiCss + panelCss), dialog);
    document.body.append(this.host);
    this.badge.setAttribute("aria-expanded", "true");
    this.shown = undefined;
    this.update(state);
    dialog.focus({ preventScroll: true });
    document.addEventListener("pointerdown", this.onOutside, true);
    document.addEventListener("keydown", this.onKey, true);
    addEventListener("resize", this.place);
  }

  /** Under the badge, or above it when the badge floats at the bottom of the page. */
  private readonly place = () => {
    if (!this.host) return;
    const width = Math.min(384, innerWidth - 16);
    const at = this.badge.getBoundingClientRect();
    const left = Math.max(8, Math.min(at.left, innerWidth - width - 8));
    const floating = this.badge.classList.contains("floating");
    this.host.style.cssText = floating
      ? `all:initial;position:fixed;z-index:2147483647;width:${width}px;left:${left}px;bottom:${innerHeight - at.top + 8}px`
      : `all:initial;position:absolute;z-index:2147483647;width:${width}px;left:${left + scrollX}px;top:${at.bottom + scrollY + 8}px`;
  };

  private readonly onOutside = (e: Event) => {
    const path = e.composedPath();
    if (!path.includes(this.host!) && !path.includes(this.badge)) this.close();
  };
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") this.close();
  };
}

/** Follow the site's own theme setting, which can differ from the computer's. */
function isDark(): boolean {
  const root = document.documentElement;
  const mode = root.dataset["colorMode"]; // GitHub, Bitbucket
  if (mode === "dark" || mode === "light") return mode === "dark";
  if (root.classList.contains("gl-dark")) return true;
  return mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches;
}

let font: Promise<void> | undefined;
/** Only fetched when a panel opens. Without it the panel uses the system font. */
function loadFont(): Promise<void> {
  font ??= (async () => {
    const data = await chrome.runtime.sendMessage<Message, string | undefined>({ type: "font" });
    if (!data) return;
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    document.fonts.add(await new FontFace("Sofia Sans", bytes, { weight: "1 1000" }).load());
  })().catch(() => undefined);
  return font;
}
