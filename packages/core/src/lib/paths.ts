export function basename(p: string): string {
  const i = p.lastIndexOf("/");
  return i === -1 ? p : p.slice(i + 1);
}

export function dirname(p: string): string {
  const i = p.lastIndexOf("/");
  return i === -1 ? "" : p.slice(0, i);
}

/** Join a folder from the repo with a relative reference such as "./x/../y.js". */
export function resolveIn(dir: string, ref: string): string | undefined {
  const parts = dir ? dir.split("/") : [];
  for (const part of ref.replace(/\\/g, "/").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) return undefined;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join("/");
}

/** Paths inside dependency folders are vendored code, not the repo's own config. */
export function isVendored(p: string): boolean {
  return /(^|\/)(node_modules|bower_components|vendor)\//i.test(p);
}

/** Test code and fixtures: not installed or run by a normal setup. */
export const TEST_PATH =
  /(^|\/)(tests?|__tests__|spec|specs|testdata|test-data|fixtures?|baselines?|__snapshots__|e2e)\/|\.(spec|test)\.\w+$|_(test|spec)\.(go|py|rb|exs|dart|cc|cpp|c)$|(^|\/)test_[^/]+\.py$/i;

const PROJECT_MANIFEST = /(^|\/)(package\.json|pyproject\.toml|setup\.py|requirements\.txt|Cargo\.toml|go\.mod|pom\.xml|build\.gradle(\.kts)?|composer\.json|Gemfile|CMakeLists\.txt|Makefile)$/i;

/**
 * Tell test fixtures apart from a project that simply lives in a folder
 * called "test". A take-home is often shipped as `test/package.json`, so a
 * file only counts as a fixture when a real project sits above the test folder.
 */
export function fixtureMatcher(paths: Iterable<string>): (path: string) => boolean {
  const projectDirs = new Set<string>();
  for (const p of paths) if (PROJECT_MANIFEST.test(p)) projectDirs.add(dirname(p));
  return (p) => {
    const m = TEST_PATH.exec(p);
    if (!m) return false;
    // Folders above the first test-looking segment, or above the file itself for "x.test.js".
    let dir = m[0].endsWith("/") ? p.slice(0, m.index) : dirname(p);
    for (;;) {
      if (projectDirs.has(dir)) return true;
      if (dir === "") return false;
      dir = dirname(dir);
    }
  };
}

/** Generated or minified files that are long and dense by design. */
export const GENERATED =
  /(\.min\.\w+$|(^|\/)(dist|build|out|coverage|\.next|public\/assets|static\/js|vendor|third[_-]?party|\.yarn\/(releases|plugins))\/|\.bundle\.\w+$|-lock\.|\.lock$|\.map$|\.snap$|\.d\.ts$|[.-][0-9a-f]{8,20}\.(c|m)?js$)/i;

export const SOURCE_FILE = /\.(c?js|mjs|jsx|ts|tsx|cts|mts|py|rb|php|sh|bash|ps1|psm1|bat|cmd|vue|svelte|rs|go|java|kt|gradle|groovy|lua|pl)$/i;
