import { POPULAR_NPM, POPULAR_PYPI, type ScannedFile } from "@repo-safety/core";
import type { Ecosystem } from "./lookup.js";

export interface Dependency {
  ecosystem: Ecosystem;
  name: string;
  file: string;
  line?: number;
}

const POPULAR: Record<Ecosystem, Set<string>> = { npm: new Set(POPULAR_NPM), pypi: new Set(POPULAR_PYPI) };
const NPM_NAME = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/i;
const PYPI_NAME = /^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$/;

/** Registry dependencies the project asks for directly, minus the famous ones. */
export function listDependencies(files: ScannedFile[]): Dependency[] {
  const out = new Map<string, Dependency>();
  const add = (d: Dependency) => {
    const key = `${d.ecosystem}:${d.name.toLowerCase()}`;
    if (!POPULAR[d.ecosystem].has(d.name.toLowerCase()) && !out.has(key)) out.set(key, d);
  };
  const manifests = files.filter((f) => f.content !== undefined && !/(^|\/)(node_modules|vendor|fixtures?|__tests__|testdata)\//i.test(f.path)).sort((a, b) => a.path.split("/").length - b.path.split("/").length);
  const workspacePackages = new Set(manifests.filter((f) => /(^|\/)package\.json$/i.test(f.path)).map((f) => parse(f.content!)?.["name"]));

  for (const f of manifests) {
    if (/(^|\/)package\.json$/i.test(f.path)) {
      const pkg = parse(f.content!);
      for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
        const deps = pkg?.[field];
        if (typeof deps !== "object" || deps === null) continue;
        for (const [alias, spec] of Object.entries(deps)) {
          if (typeof spec !== "string") continue;
          const name = spec.startsWith("npm:") ? spec.slice(4).replace(/(?!^)@.*$/, "") : alias;
          const local = /^(workspace|file|link|portal|patch|catalog|https?|git|github|gitlab|bitbucket|gist)[:+]|^[\w-]+\/[\w.-]+/i.test(spec);
          if (local || workspacePackages.has(name) || !NPM_NAME.test(name)) continue;
          add({ ecosystem: "npm", name, file: f.path, line: lineOf(f.content!, `"${alias}"`) });
        }
      }
    } else if (/(^|\/)requirements[^/]*\.txt$/i.test(f.path)) {
      f.content!.split("\n").forEach((raw, i) => {
        const l = raw.trim();
        if (!l || /^[#-]|:\/\/|^\.|^\//.test(l)) return;
        const name = l.split(/[\s<>=!~;[@#]/)[0]!;
        if (PYPI_NAME.test(name)) add({ ecosystem: "pypi", name, file: f.path, line: i + 1 });
      });
    }
  }
  return [...out.values()];
}

function parse(content: string): Record<string, unknown> | undefined {
  try {
    const v: unknown = JSON.parse(content);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function lineOf(content: string, needle: string): number | undefined {
  const at = content.indexOf(needle);
  return at === -1 ? undefined : content.slice(0, at).split("\n").length;
}
