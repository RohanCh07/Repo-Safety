import { rm } from "node:fs/promises";
import { copyFonts } from "@repo-safety/ui/fonts";
import { build } from "esbuild";

const minify = process.argv.includes("--minify");
await rm("dist", { recursive: true, force: true });

// The extension and the scanner, in one CommonJS file for the VS Code extension host.
await build({
  entryPoints: ["src/extension.ts"],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  outfile: "dist/extension.js",
  external: ["vscode"],
  mainFields: ["module", "main"], // jsonc-parser's main build can't be bundled
  sourcemap: true,
  minify,
});

// The pages of the sidebar and the report tab.
await build({
  entryPoints: ["home", "report"].flatMap((name) => [`src/webview/${name}.ts`, `src/webview/${name}.css`]),
  bundle: true,
  format: "iife",
  target: "chrome122",
  external: ["fonts/*"],
  outdir: "dist",
  minify,
});
await copyFonts("dist");
