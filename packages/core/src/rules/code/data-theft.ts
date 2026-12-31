import { isVendored, SOURCE_FILE } from "../../lib/paths.js";
import { andList, findLine } from "../../lib/text.js";
import type { Finding, Rule } from "../../types.js";

const RULE_ID = "data-theft";

/**
 * Places on a developer's computer that hold secrets. One mention can be
 * innocent, and tools keep deny-lists of key files, so a finding needs two
 * places and at least one of them a browser, wallet or keychain (`personal`).
 */
const SECRET_PLACES: { what: string; re: RegExp; personal?: true }[] = [
  { what: "saved browser passwords", re: /Login Data|logins\.json|key4\.db/, personal: true },
  { what: "browser cookies", re: /cookies\.sqlite|Network[\\/]+Cookies/, personal: true },
  { what: "browser profiles", re: /Google[\\/]+Chrome[\\/]+User Data|BraveSoftware[\\/]+Brave-Browser|Application Support[\\/]+(Google|BraveSoftware|Firefox)/, personal: true },
  { what: "crypto wallet extensions", re: /nkbihfbeogaeaoehlefnkodbefgpgknn|bfnaelmomeimhlpmgjnjophhpkkoljpa|hnfanknocfeofbddgcijnmhnfnkdnaad|ibnejdfjmmkpcnlpebklmnkoeoihofec|Local Extension Settings/, personal: true },
  { what: "crypto wallet files", re: /\.config[\\/]+solana[\\/]+id\.json|Exodus[\\/]+exodus\.wallet|Electrum[\\/]+wallets|wallet\.dat/i, personal: true },
  { what: "the macOS keychain", re: /login\.keychain(-db)?/, personal: true },
  { what: "SSH keys", re: /\.ssh[\\/]+id_(rsa|ed25519|ecdsa)/ },
  { what: "cloud credentials", re: /\.aws[\\/]+credentials|\.config[\\/]+gcloud[\\/]+(credentials|application_default)|\.azure[\\/]+accessTokens/ },
];

/** Sends every environment variable (API keys, tokens) somewhere else. */
const ENV_UPLOAD = [
  /\b(axios(\.\w+)?|fetch|got(\.\w+)?|request(\.\w+)?|\.post)\s*\([^;\n]{0,400}(\.\.\.\s*process\.env\b(?!\s*\.)|JSON\.stringify\(\s*process\.env\s*\)|[{,:]\s*process\.env\s*[,})])/,
  /\brequests\.(post|put|get)\s*\([^\n]{0,400}(dict\(\s*os\.environ\s*\)|os\.environ\.copy\(\)|=\s*os\.environ\b(?!\s*[.[]))/,
  /\bcurl\b[^\n|]{0,300}(-d|--data(-\w+)?)\s+["']?(\$\((env|printenv)\)|@-)[^\n]*|\b(env|printenv)\s*\|\s*curl\b/,
];

export const dataTheftRule: Rule = {
  id: RULE_ID,
  title: "Code that collects secrets",
  description: "Finds code that reads several password, wallet or key stores, or sends all environment variables to a server.",
  check(ctx) {
    const findings: Finding[] = [];
    for (const file of ctx.files) {
      if (!file.content || !SOURCE_FILE.test(file.path) || isVendored(file.path) || ctx.isFixture(file.path)) continue;
      const content = file.content;

      const places = SECRET_PLACES.filter((p) => p.re.test(content));
      if (places.length >= 2 && places.some((p) => p.personal)) {
        findings.push({
          ruleId: RULE_ID,
          severity: "dangerous",
          trigger: "run",
          title: "Code looks for passwords, wallets or keys on your computer",
          explanation: `${file.path} refers to ${andList(places.map((p) => p.what))}. Programs that go through several of these are usually stealing them.`,
          recommendation: "Do not run this project. If you already did, change your passwords and move any crypto to a new wallet from another device.",
          file: file.path,
          ...findLine(content, places[0]!.re),
        });
      }

      for (const re of ENV_UPLOAD) {
        if (!re.test(content)) continue;
        findings.push({
          ruleId: RULE_ID,
          severity: "dangerous",
          trigger: "run",
          title: "Sends all your environment variables to a server",
          explanation: `${file.path} uploads every environment variable. Those often include API keys, tokens and passwords.`,
          recommendation: "Do not run this project. If you already did, replace every key that was set in that terminal.",
          file: file.path,
          ...findLine(content, re),
        });
        break;
      }
    }
    return findings;
  },
};
