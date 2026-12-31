import { getScan, startScan, type Scan } from "./api.js";
import { byId, h } from "./dom.js";
import { renderReport } from "./render-report.js";

const main = byId("main");
const example = location.pathname === "/example";
const id = location.pathname.split("/").pop() ?? "";

async function load() {
  const source = example ? document.body.dataset["example"]! : `/api/scans/${encodeURIComponent(id)}`;
  let delay = 600;
  for (;;) {
    const scan = await getScan(source);
    if (scan.status === "done" && scan.report) return show(scan);
    if (scan.status === "failed") return showProblem("The check didn’t finish", scan.error ?? "Something went wrong. Try again.");
    byId("state").textContent = scan.status === "queued" ? "Waiting for a free scanner" : "Reading the files";
    byId("detail").textContent = `${scan.target}. Nothing in it is run. Most projects take a few seconds.`;
    await new Promise((resolve) => setTimeout(resolve, delay));
    delay = Math.min(delay * 1.4, 4000);
  }
}

function show(scan: Scan) {
  const again = async () => {
    const origin = scan.report!.origin;
    if (!origin) return location.assign("/");
    const domain = { github: "github.com", gitlab: "gitlab.com", bitbucket: "bitbucket.org" }[origin.host];
    location.assign(`/r/${(await startScan(`https://${domain}/${origin.owner}/${origin.repo}`)).id}`);
  };
  main.replaceChildren(...renderReport(scan, { example, again }));
  document.title = `${main.querySelector("h1")!.textContent}: ${scan.target} | Repo-Safety`;
  main.setAttribute("aria-busy", "false");
}

function showProblem(title: string, detail: string) {
  main.replaceChildren(h("div", { class: "pending" }, h("h1", {}, title), h("p", {}, detail), h("p", {}, h("a", { class: "primary", href: "/" }, "Check another repo"))));
  main.setAttribute("aria-busy", "false");
}

load().catch((err: Error) => showProblem("This report can’t be shown", err.message));
