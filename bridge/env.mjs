import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const BASE_ENV_ALLOWLIST = [
  "PATH",
  "HOME",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "TMPDIR",
  "TEMP",
  "TMP",
  "USER",
  "LOGNAME",
  "SHELL",
  "TERM",
  "TYPESAFE_API_KEY",
];

const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function readDotEnvKey(filePath, key) {
  try {
    const text = fs.readFileSync(filePath, "utf8");
    for (const line of text.split("\n")) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match?.[1] === key) return match[2].replace(/^['"]|['"]$/g, "").trim();
    }
  } catch {
    return "";
  }
  return "";
}

export function userEnvFile({ home = os.homedir(), platform = process.platform } = {}) {
  return platform === "darwin"
    ? path.join(home, "Library/Application Support/codex-cua-jev/.env")
    : path.join(home, ".config/codex-cua-jev/.env");
}

export function loadConfiguredApiKey({
  env = process.env,
  repoRoot,
  home = os.homedir(),
  platform = process.platform,
} = {}) {
  if (env.TYPESAFE_API_KEY?.trim()) return env.TYPESAFE_API_KEY.trim();
  const files = [
    env.CODEX_CUA_JEV_ENV_FILE,
    userEnvFile({ home, platform }),
    repoRoot ? path.join(repoRoot, ".env.local") : null,
  ].filter(Boolean);
  for (const file of files) {
    const key = readDotEnvKey(file, "TYPESAFE_API_KEY");
    if (key) return key;
  }
  return "";
}

export function buildChildEnv({ parentEnv = process.env, overrides = {}, apiKey = "" } = {}) {
  const env = {};
  const extraNames = String(parentEnv.CODEX_CUA_ENV_ALLOWLIST || "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);

  for (const name of [...BASE_ENV_ALLOWLIST, ...extraNames]) {
    if (!ENV_NAME_RE.test(name)) continue;
    if (parentEnv[name] !== undefined) env[name] = parentEnv[name];
  }

  if (!env.PATH) env.PATH = "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin";
  if (!env.HOME) env.HOME = os.homedir();
  if (apiKey) env.TYPESAFE_API_KEY = apiKey;

  return { ...env, ...overrides };
}
