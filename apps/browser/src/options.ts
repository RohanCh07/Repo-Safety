import { loadSettings } from "./shared.js";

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
