export type Child = Node | string | undefined | false | null | "";

/** Build an element. Text always goes in as text, never as HTML, because reports quote hostile files. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | undefined> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) if (value !== undefined) el.setAttribute(name, value);
  el.append(...children.filter((c): c is Node | string => Boolean(c)));
  return el;
}

/** Show `code` between backticks as code. The scanner writes its explanations that way. */
export function prose(text: string): Node[] {
  return text.split("`").map((part, i) => (i % 2 ? h("code", {}, part) : document.createTextNode(part)));
}

export function button(label: string, onClick: () => void, className = "button"): HTMLButtonElement {
  const el = h("button", { type: "button", class: className }, label);
  el.addEventListener("click", onClick);
  return el;
}

const SVG = "http://www.w3.org/2000/svg";

/** An icon drawn from paths on a 32 by 32 grid. Every path gets its own class for its colour. */
export function icon(className: string, paths: [className: string, d: string][]): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 32 32");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  for (const [name, d] of paths) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("class", name);
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

export const FOLDER = "M2 8a3 3 0 0 1 3-3h7l3.2 3.5H27a3 3 0 0 1 3 3V25a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3z";
export const ITEM = "M15 13h10v10H15z";

export const mark = () => icon("mark", [["mark-folder", FOLDER], ["mark-item", ITEM]]);
