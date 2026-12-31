import { checkCommand } from "@repo-safety/core/command";
import { startScan, uploadZip, type Scan } from "./api.js";
import { byId, h } from "./dom.js";
import { findRepoLink } from "./repo-link.js";
import { setupScanner } from "./scanner.js";
import { setupTabs } from "./tabs.js";

const MAX_ZIP_BYTES = 50 * 1024 * 1024;

const showTab = setupTabs(document.querySelector<HTMLElement>('[role="tablist"]')!);
setupScanner(document.querySelector<HTMLElement>(".stage")!, byId<HTMLInputElement>("wipe"));

/** Start a scan and go to its report. Errors appear under the field. */
async function submit(form: HTMLFormElement, message: HTMLElement, busy: string, start: () => Promise<Scan>) {
  const button = form.querySelector("button")!;
  const label = button.textContent;
  message.textContent = "";
  button.disabled = true;
  button.textContent = busy;
  try {
    location.assign(`/r/${(await start()).id}`);
  } catch (err) {
    message.textContent = (err as Error).message;
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

const linkForm = byId<HTMLFormElement>("panel-link");
const url = byId<HTMLInputElement>("url");
linkForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const message = byId("link-message");
  if (!url.value.trim()) {
    message.textContent = "Paste the link to the project first.";
    url.focus();
    return;
  }
  void submit(linkForm, message, "Checking…", () => startScan(url.value.trim()));
});

const zipForm = byId<HTMLFormElement>("panel-zip");
const zip = byId<HTMLInputElement>("zip");
zipForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const message = byId("zip-message");
  const file = zip.files?.[0];
  if (!file) message.textContent = "Choose the ZIP file first.";
  else if (!/\.zip$/i.test(file.name)) message.textContent = "Only .zip files can be checked.";
  else if (file.size > MAX_ZIP_BYTES) message.textContent = "This ZIP is larger than 50 MB. Use the command line tool for it.";
  else void submit(zipForm, message, "Uploading…", () => uploadZip(file));
});

// A ZIP can be dropped anywhere on the form.
const checker = byId("check");
checker.addEventListener("dragover", (e) => {
  if (!e.dataTransfer?.types.includes("Files")) return;
  e.preventDefault();
  showTab("tab-zip");
  zipForm.classList.add("drop");
});
checker.addEventListener("dragleave", () => zipForm.classList.remove("drop"));
checker.addEventListener("drop", (e) => {
  if (!e.dataTransfer?.files.length) return;
  e.preventDefault();
  zipForm.classList.remove("drop");
  zip.files = e.dataTransfer.files;
  zipForm.requestSubmit();
});

const commandForm = byId<HTMLFormElement>("panel-command");
const command = byId<HTMLTextAreaElement>("command");
const result = byId("command-result");
commandForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!command.value.trim()) return command.focus();
  const report = checkCommand(command.value);
  result.dataset["verdict"] = report.verdict;
  result.replaceChildren(h("strong", {}, report.summary), report.reasons.length ? h("ul", {}, ...report.reasons.map((r) => h("li", {}, `It ${r}.`))) : "");
});
command.addEventListener("input", () => {
  result.replaceChildren();
  delete result.dataset["verdict"];
});

// Links from the browser extension and from Android's share menu arrive in the address.
const query = new URLSearchParams(location.search);
const shared = findRepoLink([query.get("url"), query.get("text"), query.get("title")]);
const pasted = new URLSearchParams(location.hash.slice(1)).get("command");
if (shared) {
  url.value = shared;
  history.replaceState(null, "", "/"); // so going back doesn't start it again
  linkForm.requestSubmit();
} else if (pasted) {
  showTab("tab-command");
  command.value = pasted;
  history.replaceState(null, "", "/");
  commandForm.requestSubmit();
}
