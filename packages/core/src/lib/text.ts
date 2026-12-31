/** 1-based line number of a character offset. */
export function lineAt(content: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < content.length; i++) if (content.charCodeAt(i) === 10) line++;
  return line;
}

/** The trimmed text of a 1-based line, shortened for display. */
export function lineText(content: string, line: number, max = 200): string {
  let start = 0;
  for (let n = 1; n < line; n++) {
    const nl = content.indexOf("\n", start);
    if (nl === -1) return "";
    start = nl + 1;
  }
  const end = content.indexOf("\n", start);
  return shorten(content.slice(start, end === -1 ? undefined : end), max);
}

function shorten(line: string, max: number): string {
  const text = line.trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** Find the first line in `content` that matches `re`. */
export function findLine(content: string, re: RegExp): { line: number; snippet: string } | undefined {
  const lines = content.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (re.test(lines[i]!)) return { line: i + 1, snippet: shorten(lines[i]!, 200) };
  }
  return undefined;
}

export function quote(s: string, max = 120): string {
  const t = s.replace(/\s+/g, " ").trim();
  return `\`${t.length > max ? `${t.slice(0, max)}…` : t}\``;
}

/** ["a", "b", "c"] becomes "a, b and c". */
export function andList(items: string[]): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}
