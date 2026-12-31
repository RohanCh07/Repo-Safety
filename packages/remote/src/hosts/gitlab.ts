import { getCapped } from "../http.js";
import { apiCommit, type HostAdapter } from "./adapter.js";

export const gitlab: HostAdapter = {
  archiveUrl(r, commit) {
    const ref = encodeURIComponent(commit ?? r.ref ?? "HEAD");
    return `https://gitlab.com/${r.owner}/${r.repo}/-/archive/${ref}/${r.repo}-${ref}.zip`;
  },

  async commitFromApi(r, req) {
    const project = encodeURIComponent(`${r.owner}/${r.repo}`);
    const res = await getCapped(`https://gitlab.com/api/v4/projects/${project}/repository/commits/${encodeURIComponent(r.ref ?? "HEAD")}`, { ...req, maxBytes: 200_000 });
    return apiCommit(res.status, res.status === 200 ? (JSON.parse(res.body.toString("utf8")) as { id?: string }).id : undefined);
  },
};
