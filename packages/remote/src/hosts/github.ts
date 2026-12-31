import { getCapped } from "../http.js";
import { apiCommit, type HostAdapter } from "./adapter.js";

export const github: HostAdapter = {
  archiveUrl: (r, commit) => `https://codeload.github.com/${r.owner}/${r.repo}/zip/${encodeURIComponent(commit ?? r.ref ?? "HEAD")}`,

  async commitFromApi(r, req) {
    const res = await getCapped(`https://api.github.com/repos/${r.owner}/${r.repo}/commits/${encodeURIComponent(r.ref ?? "HEAD")}`, {
      ...req,
      accept: "application/vnd.github.sha",
      maxBytes: 10_000,
    });
    return apiCommit(res.status, res.body.toString("utf8").trim(), [404, 422]);
  },

  async listFiles(r, commit, req) {
    const res = await getCapped(`https://api.github.com/repos/${r.owner}/${r.repo}/git/trees/${commit}?recursive=1`, { ...req, maxBytes: 20 * 1024 * 1024 });
    if (res.status !== 200) return undefined;
    const tree = (JSON.parse(res.body.toString("utf8")) as { tree?: { path: string; type: string }[] }).tree;
    return tree?.filter((e) => e.type === "blob").map((e) => e.path);
  },

  rawFileUrl: (r, commit, path) => `https://raw.githubusercontent.com/${r.owner}/${r.repo}/${commit}/${path.split("/").map(encodeURIComponent).join("/")}`,
};
