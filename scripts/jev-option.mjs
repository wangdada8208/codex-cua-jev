import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const JEV_ENV_VAR = "CODEX_CUA_JEV_ENABLED";

const TRUE_VALUES = new Set(["1", "true", "yes", "on"]);
const FALSE_VALUES = new Set(["0", "false", "no", "off"]);

export function userJevConfigFile({ home = os.homedir(), platform = process.platform } = {}) {
  return platform === "darwin"
    ? path.join(home, "Library/Application Support/codex-cua-jev/config.json")
    : path.join(home, ".config/codex-cua-jev/config.json");
}

function parseBooleanEnv(value) {
  const normalized = String(value).trim().toLowerCase();
  if (TRUE_VALUES.has(normalized)) return true;
  if (FALSE_VALUES.has(normalized)) return false;
  throw new Error(`Invalid ${JEV_ENV_VAR} value "${value}". Use one of: 1, 0, true, false, yes, no, on, off.`);
}

export function resolveJevOption({
  argv = [],
  env = process.env,
  home = os.homedir(),
  platform = process.platform,
} = {}) {
  let flag = null;
  for (const arg of argv) {
    if (arg === "--with-jev") flag = true;
    if (arg === "--without-jev") flag = false;
  }
  const configFile = userJevConfigFile({ home, platform });

  if (flag !== null) {
    return { enabled: flag, source: "flag", configFile };
  }

  if (env[JEV_ENV_VAR] !== undefined) {
    return { enabled: parseBooleanEnv(env[JEV_ENV_VAR]), source: "environment", configFile };
  }

  if (fs.existsSync(configFile)) {
    try {
      const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
      if (typeof config.jevEnabled === "boolean") {
        return { enabled: config.jevEnabled, source: "config", configFile };
      }
    } catch (err) {
      return { enabled: false, source: "default", configFile, configError: err.message };
    }
  }

  return { enabled: false, source: "default", configFile };
}

export function setJevEnabled(enabled, { home = os.homedir(), platform = process.platform } = {}) {
  if (typeof enabled !== "boolean") throw new Error("setJevEnabled requires a boolean");
  const configFile = userJevConfigFile({ home, platform });
  let config = {};
  try {
    const existing = JSON.parse(fs.readFileSync(configFile, "utf8"));
    if (existing && typeof existing === "object" && !Array.isArray(existing)) config = existing;
  } catch {}
  config.jevEnabled = enabled;

  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  const tmpPath = `${configFile}.tmp.${process.pid}.${Math.random().toString(16).slice(2)}`;
  fs.writeFileSync(tmpPath, JSON.stringify(config, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(tmpPath, configFile);
  return configFile;
}
