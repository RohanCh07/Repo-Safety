import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { copyFonts } from "@repo-safety/ui/fonts";
import { build } from "esbuild";

// Output: dist/chrome (Chrome, Edge, Brave, Opera) and dist/firefox, each ready to load unpacked or to zip.
// REPO_SAFETY_API is the server the extension talks to: set it to your public address for a store build.
const api = (process.env.REPO_SAFETY_API || "http://localhost:8080").replace(/\/+$/, "");
const manifest = JSON.parse(await readFile("static/manifest.json", "utf8"));
const { protocol, hostname } = new URL(api);
manifest.host_permissions = [`${protocol}//${hostname}/*`]; // no port: Firefox rejects them

const targets = {
  chrome: { ...manifest, minimum_chrome_version: "116", background: { service_worker: "background.js" } },
  firefox: {
    ...manifest,
    background: { scripts: ["background.js"] },
    browser_specific_settings: {
      gecko: {
        id: "repo-safety@rohanch07",
        strict_min_version: "140.0",
        data_collection_permissions: { required: ["browsingActivity"] },
      },
    },
  },
};

await rm("dist", { recursive: true, force: true });
for (const [name, contents] of Object.entries(targets)) {
  const out = `dist/${name}`;
  await mkdir(out, { recursive: true });
  await build({
    entryPoints: { background: "src/background.ts", content: "src/content.ts", popup: "src/popup.ts", options: "src/options.ts" },
    bundle: true,
    format: "iife",
    target: name === "chrome" ? "chrome116" : "firefox140",
    define: { REPO_SAFETY_API: JSON.stringify(api) },
    loader: { ".css": "text" }, // the panel carries its styles inside its shadow root
    outdir: out,
  });
  await build({ entryPoints: ["src/styles/popup.css", "src/styles/options.css"], bundle: true, external: ["fonts/*"], outdir: out });
  await copyFonts(out);
  await cp("static", out, { recursive: true });
  await writeFile(`${out}/manifest.json`, `${JSON.stringify(contents, null, 2)}\n`);
}
