import { FOLDER, h, icon, ITEM, mark } from "@repo-safety/ui";
import { badgeLabel, loadSettings, type BadgeVerdict } from "./shared.js";

if (matchMedia("(prefers-color-scheme: dark)").matches) document.body.classList.add("dark");
document.getElementById("brand")!.prepend(mark());

const LEGEND: [BadgeVerdict, string][] = [
  ["dangerous", "A trap was found. Don’t open or install the project."],
  ["suspicious", "Something is worth checking first. The report says what and where."],
  ["clear", "No known traps. This lowers the risk but can’t guarantee safety."],
  ["ask", "Not checked yet. Click the badge to check it."],
];
for (const [verdict, meaning] of LEGEND) {
  const badge = h("span", { class: "repo-safety-badge", "data-verdict": verdict }, icon("repo-safety-mark", [["repo-safety-folder", FOLDER], ["repo-safety-item", ITEM]]), badgeLabel({ verdict }).text);
  document.getElementById("legend")!.append(h("div", {}, h("dt", {}, badge), h("dd", {}, meaning)));
}

const api = document.getElementById("api") as HTMLInputElement;
const auto = document.getElementById("auto") as HTMLInputElement;
const status = document.getElementById("status")!;

void loadSettings().then((s) => {
  api.value = s.api;
  auto.checked = s.auto;
});

document.getElementById("form")!.addEventListener("submit", async (event) => {
  event.preventDefault();
  status.textContent = await save();
});

async function save(): Promise<string> {
  const url = URL.canParse(api.value.trim()) ? new URL(api.value.trim()) : undefined;
  if (!url) return "That address isn't valid. It should look like https://example.com.";
  const local = url.hostname === "localhost";
  if (url.protocol !== "https:" && !local) return "Use an https address. Plain http only works for localhost.";
  // The extension can only call servers it was allowed to.
  if (!local && !(await chrome.permissions.request({ origins: [`https://${url.hostname}/*`] }))) return "Not saved, because access to that server was refused.";
  await chrome.storage.sync.set({ api: url.origin, auto: auto.checked });
  return "Saved.";
}
