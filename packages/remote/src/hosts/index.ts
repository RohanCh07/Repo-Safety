import type { RepoRef } from "../repo-url.js";
import type { HostAdapter } from "./adapter.js";
import { bitbucket } from "./bitbucket.js";
import { github } from "./github.js";
import { gitlab } from "./gitlab.js";

export type { ApiCommit, HostAdapter, HostRequest } from "./adapter.js";

export const hosts: Record<RepoRef["host"], HostAdapter> = { github, gitlab, bitbucket };
