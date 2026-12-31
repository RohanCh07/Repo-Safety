import { cp, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const file = (id) => fileURLToPath(import.meta.resolve(id));

/** Copy the fonts that fonts.css asks for into `<dir>/fonts`. */
export async function copyFonts(dir) {
  const out = path.join(dir, "fonts");
  await mkdir(out, { recursive: true });
  await cp(file("@fontsource-variable/sofia-sans/files/sofia-sans-latin-wght-normal.woff2"), path.join(out, "sofia-sans.woff2"));
  await cp(file("@fontsource/commit-mono/files/commit-mono-latin-400-normal.woff2"), path.join(out, "commit-mono.woff2"));
}
