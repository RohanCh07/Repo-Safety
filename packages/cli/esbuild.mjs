import { chmod, rm } from "node:fs/promises";
import { build } from "esbuild";

// One file per command and no runtime dependencies: `npx repo-safety` has
// nothing else to download, and nothing else that could be tampered with.
await rm("dist", { recursive: true, force: true });
await build({
  entryPoints: ["src/cli.ts"],
  bundle: true,
  mainFields: ["module", "main"], // jsonc-parser's main build can't be bundled
  splitting: true, // the MCP server is only loaded by `repo-safety mcp`
  platform: "node",
  target: "node20",
  format: "esm",
  outdir: "dist",
  chunkNames: "chunks/[name]-[hash]",
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
});
await chmod("dist/cli.js", 0o755);
