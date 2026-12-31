import { fixtureMatcher } from "./lib/paths.js";
import type { RuleContext, ScannedFile, SourceKind } from "./types.js";

/** Build the shared, read-only view of the repository that every rule sees. */
export function createContext(files: ScannedFile[], source: SourceKind, missingFiles: string[] = []): RuleContext {
  const byPath = new Map<string, ScannedFile>();
  for (const f of files) byPath.set(f.path.toLowerCase(), f);
  return {
    files,
    source,
    missingFiles,
    find: (path) => byPath.get(path.toLowerCase()),
    isFixture: fixtureMatcher(files.map((f) => f.path)),
  };
}
