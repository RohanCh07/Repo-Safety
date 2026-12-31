import { getCapped } from "../http.js";
import { apiCommit, type HostAdapter } from "./adapter.js";

export const bitbucket: HostAdapter = {
  archiveUrl: (r, commit) => `https://bitbucket.org/${r.owner}/${r.repo}/get/${encodeURIComponent(commit ?? r.ref ?? "HEAD")}.zip`,

  async commitFromApi(r, req) {
    const res = await getCapped(`https://api.bitbucket.org/2.0/repositories/${r.owner}/${r.repo}/commit/${encodeURIComponent(r.ref ?? "HEAD")}`, { ...req, maxBytes: 200_000 });
    return apiCommit(res.status, res.status === 200 ? (JSON.parse(res.body.toString("utf8")) as { hash?: string }).hash : undefined);
  },
};
