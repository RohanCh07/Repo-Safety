import type { RepoOrigin, SourceKind } from "../types.js";
import { repoUrl } from "./links.js";

export interface SafeStep {
  title: string;
  detail: string;
  url?: string;
  command?: string;
}

/** Practical ways to look at a project without trusting it, safest first. */
export function safeOpenSteps(target: { source: SourceKind; origin?: RepoOrigin }): SafeStep[] {
  const o = target.origin;
  const steps: SafeStep[] = [];
  if (o?.host === "github") {
    steps.push({
      title: "Read it in the browser",
      detail: "github.dev opens the code in a web editor that has no terminal and can't run anything on your computer.",
      url: `https://github.dev/${encodeURIComponent(o.owner)}/${encodeURIComponent(o.repo)}${o.commit ? `/tree/${o.commit}` : ""}`,
    });
  } else if (o) {
    steps.push({ title: "Read it in the browser", detail: "Look through the files on the website before you download anything.", url: repoUrl(o) });
  }
  steps.push({
    title: "Run it in a locked container",
    detail: "Docker keeps it away from your files, and it has no network, so it can't download more or send anything out. Run this in the project folder.",
    command: "docker run --rm -it --network none --cap-drop ALL --security-opt no-new-privileges --memory 2g --pids-limit 256 -v \"$PWD\":/work:ro -w /work node:22 bash",
  });
  steps.push({
    title: "Install packages without their scripts",
    detail: "This downloads the dependencies but doesn't let any of them run code during the install.",
    command: "npm install --ignore-scripts",
  });
  return steps;
}
