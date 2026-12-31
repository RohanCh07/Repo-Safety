# @repo-safety/remote

Everything that talks to the network, kept apart so the engine can stay offline.

- `parseRepoUrl` accepts links to github.com, gitlab.com (any group depth) and bitbucket.org, and nothing else.
- `resolveCommit` turns a branch into a commit, through the host's API or, when that is rate limited, the same request `git ls-remote` makes.
- `fetchRepo` downloads an archive. If `.gitattributes` keeps files out of it, the ones that could run by themselves are fetched separately.
- `checkReputation` asks npm and PyPI about the project's direct dependencies: missing, removed as malware, or published only days ago.
- `scanRepo` does all of it.

Every request goes through `getCapped` (`src/http.ts`): a fixed list of hosts checked on every redirect, a byte cap and a deadline. To support another Git host, add an adapter in `src/hosts`.
