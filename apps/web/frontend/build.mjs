import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import { build } from "esbuild";
import { scanFiles, toScannedFile } from "@repo-safety/core";
import { links } from "./site.config.mjs";
import { exampleFiles } from "./src/example/project.mjs";

// Output: dist/, plain files the web server sends as they are. Everything under
// assets/ has a hash in its name, so browsers can keep it forever.
const root = import.meta.dirname;
const out = path.join(root, "dist");
const assets = path.join(out, "assets");
const require = createRequire(import.meta.url);

await rm(out, { recursive: true, force: true });
await mkdir(assets, { recursive: true });
await cp(path.join(root, "static"), out, { recursive: true });

async function asset(name, data) {
  const hash = createHash("sha256").update(data).digest("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 10);
  const { name: base, ext } = path.parse(name);
  const file = `${base}-${hash}${ext}`;
  await writeFile(path.join(assets, file), data);
  return `/assets/${file}`;
}

const fonts = {
  sans: await asset("sofia-sans.woff2", await readFile(require.resolve("@fontsource-variable/sofia-sans/files/sofia-sans-latin-wght-normal.woff2"))),
  mono: await asset("commit-mono.woff2", await readFile(require.resolve("@fontsource/commit-mono/files/commit-mono-latin-400-normal.woff2"))),
};

const example = await exampleReport();
const vars = { "font:sans": fonts.sans, "font:mono": fonts.mono, "json:example": await asset("example.json", JSON.stringify(example)) };

for (const page of ["home", "report"]) {
  const css = await bundle(`src/styles/${page}.css`, { external: ["FONT_*"] });
  vars[`css:${page}`] = await asset(`${page}.css`, css.replaceAll("FONT_SANS", fonts.sans).replaceAll("FONT_MONO", fonts.mono));
  vars[`js:${page}`] = await asset(`${page}.js`, await bundle(`src/scripts/${page}.ts`, { format: "iife" }));
}

const partials = { header: await page("partials/header.html"), footer: await page("partials/footer.html"), head: await page("partials/head.html") };
for (const [source, target] of [["home.html", "index.html"], ["report.html", "report.html"]]) {
  let html = await page(source);
  html = html.replace(/\{\{> (\w+)\}\}/g, (_, name) => partials[name].trimEnd());
  html = html.replace(/\{\{get:([^|}]+)\|([^}]+)\}\}/g, (_, stores, folder) => getLinks(stores, folder));
  html = html.replaceAll("{{repo}}", links.repo).replace(/\{\{(\w+:\w+)\}\}/g, (all, key) => vars[key] ?? fail(`Unknown placeholder ${all} in ${source}`));
  if (html.includes("{{")) fail(`Unfilled placeholder in ${source}`);
  await writeFile(path.join(out, target), html);
}
await compress(out);

function page(name) {
  return readFile(path.join(root, "src/pages", name), "utf8");
}

async function bundle(entry, options) {
  const result = await build({ entryPoints: [path.join(root, entry)], bundle: true, minify: true, write: false, target: ["chrome111", "firefox113", "safari16.4"], ...options });
  return result.outputFiles[0].text;
}

/** Store links once they exist. Until then, say so and point to the instructions. */
function getLinks(stores, folder) {
  const live = stores.split(",").map((s) => s.split("=")).filter(([key]) => links[key]);
  if (live.length) return live.map(([key, label]) => `<a href="${links[key]}">${label}</a>`).join("<br>");
  return `<span class="soon">Not in the stores yet.</span> <a href="${links.repo}/tree/HEAD/${folder}#readme">Set it up from source</a>`;
}

async function exampleReport() {
  const files = Object.entries(exampleFiles).map(([name, text]) => toScannedFile(name, Buffer.from(text)));
  const report = scanFiles(files, "zip", "dashboard-task.zip");
  report.stats.durationMs = 0; // keeps the build the same every time
  const { safeOpenSteps } = await import("@repo-safety/core");
  return { id: "example", status: "done", target: report.target, createdAt: "", report, safeOpen: safeOpenSteps(report) };
}

/** Compress once, here, as hard as possible. The server picks the right copy. */
async function compress(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !/\.(css|js|json|svg|webmanifest|txt)$/.test(entry.name)) continue;
    const file = path.join(entry.parentPath, entry.name);
    const data = await readFile(file);
    await writeFile(`${file}.br`, await promisify(brotliCompress)(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }));
    await writeFile(`${file}.gz`, await promisify(gzip)(data, { level: 9 }));
  }
}

function fail(message) {
  throw new Error(message);
}
