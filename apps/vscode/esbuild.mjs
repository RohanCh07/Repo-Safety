import { build } from "esbuild";

// Bundle the extension and the scanner into one CommonJS file for the VS Code extension host.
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
  minify: process.argv.includes("--minify"),
});
