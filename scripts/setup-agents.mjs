#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveJevOption, setJevEnabled } from "./jev-option.mjs";
import { installSkill } from "./skill-installer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const HOME = process.env.HOME || os.homedir();
const BRIDGE_PATH = path.join(REPO_ROOT, "bridge/server.mjs");
const SKILL_SRC_DIR = path.join(REPO_ROOT, "skill");
const NODE_BIN = process.execPath;
const SERVER_NAME = "codex-computer-use";

const SUPPORTED_TARGETS = new Set([
  "all",
  "claude",
  "cursor",
  "minimax",
  "mavis",
  "codex",
  "windsurf",
  "roo",
  "cline",
  "zed",
  "zcode",
  "pi",
  "picode",
  "opencode",
  "devin",
  "antigravity",
]);

export function readJsonStrict(filePath) {
  if (!fs.existsSync(filePath)) return {};
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    throw new Error(`Invalid JSON in ${filePath}: ${err.message}`);
  }
}

export function writeJsonAtomic(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  let backupPath = null;
  if (fs.existsSync(filePath)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backupPath = `${filePath}.bak.${stamp}.${process.pid}`;
    fs.copyFileSync(filePath, backupPath);
  }
  const tmpPath = `${filePath}.tmp.${process.pid}.${Math.random().toString(16).slice(2)}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(tmpPath, filePath);
  return backupPath;
}

function writeTextAtomic(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  let backupPath = null;
  if (fs.existsSync(filePath)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backupPath = `${filePath}.bak.${stamp}.${process.pid}`;
    fs.copyFileSync(filePath, backupPath);
  }
  const tmpPath = `${filePath}.tmp.${process.pid}.${Math.random().toString(16).slice(2)}`;
  fs.writeFileSync(tmpPath, content);
  fs.renameSync(tmpPath, filePath);
  return backupPath;
}

export function installSkillTo(targetDir, { withJev = false, removeJev = false } = {}) {
  installSkill({
    sourceDir: SKILL_SRC_DIR,
    targetDir,
    repoRoot: REPO_ROOT,
    withJev,
  });
}

function commandExists(command) {
  const result = spawnSync(command, ["--version"], { stdio: "ignore", timeout: 2_000 });
  return !result.error;
}

function serverConfig() {
  return {
    command: NODE_BIN,
    args: [BRIDGE_PATH],
  };
}

function configureMcpJson(filePath) {
  const config = readJsonStrict(filePath);
  config.mcpServers = config.mcpServers || {};
  config.mcpServers[SERVER_NAME] = serverConfig();
  writeJsonAtomic(filePath, config);
}

function configureOpenCode(filePath) {
  const config = readJsonStrict(filePath);
  config.$schema = config.$schema || "https://opencode.ai/config.json";
  config.mcp = config.mcp || {};
  config.mcp.servers = config.mcp.servers || {};
  config.mcp.servers[SERVER_NAME] = {
    type: "local",
    command: [NODE_BIN, BRIDGE_PATH],
  };
  writeJsonAtomic(filePath, config);
}

function tomlString(value) {
  return String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function configureCodexToml(filePath) {
  const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
  const header = `[mcp_servers.${SERVER_NAME}]`;
  const block = `${header}\ncommand = "${tomlString(NODE_BIN)}"\nargs = ["${tomlString(BRIDGE_PATH)}"]\n`;
  const lines = existing.split("\n");
  const start = lines.findIndex((line) => line.trim() === header);
  if (start === -1) {
    const prefix = existing && !existing.endsWith("\n") ? `${existing}\n` : existing;
    writeTextAtomic(filePath, `${prefix}${existing ? "\n" : ""}${block}`);
    return;
  }

  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trimStart().startsWith("[")) {
      end = i;
      break;
    }
  }
  const next = [...lines.slice(0, start), ...block.trimEnd().split("\n"), ...lines.slice(end)];
  writeTextAtomic(filePath, next.join("\n"));
}

function wants(targetAgent, ...names) {
  return targetAgent === "all" || names.includes(targetAgent);
}

function explicit(targetAgent, ...names) {
  return names.includes(targetAgent);
}

function shouldConfigure(targetAgent, names, detectionPath) {
  return explicit(targetAgent, ...names) || fs.existsSync(detectionPath);
}

export function main(argv = process.argv.slice(2), io = console) {
  const targetAgent = argv.find((a) => !a.startsWith("-")) || "all";
  const jevOption = resolveJevOption({ argv, env: process.env, home: HOME });
  const skillOptions = { withJev: jevOption.enabled };
  if (!SUPPORTED_TARGETS.has(targetAgent)) {
    throw new Error(`Unknown agent target "${targetAgent}". Supported values: ${[...SUPPORTED_TARGETS].join(", ")}`);
  }

  io.log("[codex-cua-jev] Universal Agent Setup Tool");
  io.log(`Repository Root: ${REPO_ROOT}`);
  io.log(`Bridge Server:   ${BRIDGE_PATH}`);
  io.log(`Node Binary:     ${NODE_BIN}`);
  io.log(`Target:          ${targetAgent}`);
  io.log(`Jev optional:    ${jevOption.enabled ? "enabled" : "disabled"} (${jevOption.source})\n`);

  const configured = [];

  if (wants(targetAgent, "claude")) {
    const claudeConfigDir = path.join(HOME, ".claude");
    const hasClaudeCli = commandExists("claude");
    if (explicit(targetAgent, "claude") || fs.existsSync(claudeConfigDir) || hasClaudeCli) {
      if (!hasClaudeCli) throw new Error("Claude target requested or detected, but the claude CLI is not on PATH");
      execFileSync(
        "claude",
        ["mcp", "add", "-s", "user", SERVER_NAME, "--", NODE_BIN, BRIDGE_PATH],
        { stdio: "pipe" }
      );
      execFileSync("claude", ["mcp", "get", SERVER_NAME], { stdio: "pipe" });
      installSkillTo(path.join(claudeConfigDir, "skills/codex-cua-jev"), skillOptions);
      configured.push("Claude Code");
    }
  }

  if (wants(targetAgent, "cursor")) {
    const cursorConfigDir = path.join(HOME, ".cursor");
    if (shouldConfigure(targetAgent, ["cursor"], cursorConfigDir)) {
      configureMcpJson(path.join(cursorConfigDir, "mcp.json"));
      installSkillTo(path.join(cursorConfigDir, "skills/codex-cua-jev"), skillOptions);
      if (fs.existsSync(path.join(HOME, ".agents"))) {
        installSkillTo(path.join(HOME, ".agents/skills/codex-cua-jev"), skillOptions);
      }
      configured.push("Cursor");
    }
  }

  if (wants(targetAgent, "minimax", "mavis")) {
    const minimaxDir = path.join(HOME, ".minimax");
    if (shouldConfigure(targetAgent, ["minimax", "mavis"], minimaxDir)) {
      const packageArgs = [path.join(REPO_ROOT, "scripts/package-plugin.mjs")];
      if (jevOption.source === "flag") packageArgs.push(jevOption.enabled ? "--with-jev" : "--without-jev");
      execFileSync(NODE_BIN, packageArgs, { stdio: "inherit" });
      configured.push("MiniMax Code / Mavis");
    }
  }

  if (wants(targetAgent, "codex")) {
    const codexDir = path.join(HOME, ".codex");
    if (shouldConfigure(targetAgent, ["codex"], codexDir)) {
      configureCodexToml(path.join(codexDir, "config.toml"));
      installSkillTo(path.join(codexDir, "skills/codex-cua-jev"), skillOptions);
      configured.push("Codex CLI");
    }
  }

  if (wants(targetAgent, "windsurf")) {
    const windsurfConfigFile = path.join(HOME, ".codeium/windsurf/mcp_config.json");
    if (shouldConfigure(targetAgent, ["windsurf"], path.dirname(windsurfConfigFile))) {
      configureMcpJson(windsurfConfigFile);
      configured.push("Windsurf");
    }
  }

  if (wants(targetAgent, "roo", "cline")) {
    const rooPath = path.join(
      HOME,
      "Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/cline_mcp_settings.json"
    );
    if (shouldConfigure(targetAgent, ["roo", "cline"], path.dirname(rooPath))) {
      configureMcpJson(rooPath);
      configured.push("Roo Code / Cline");
    }
  }

  if (wants(targetAgent, "zed")) {
    const zedSettingsFile = path.join(HOME, ".config/zed/settings.json");
    if (shouldConfigure(targetAgent, ["zed"], path.dirname(zedSettingsFile))) {
      const config = readJsonStrict(zedSettingsFile);
      config.context_servers = config.context_servers || {};
      config.context_servers[SERVER_NAME] = {
        command: {
          path: NODE_BIN,
          args: [BRIDGE_PATH],
        },
      };
      writeJsonAtomic(zedSettingsFile, config);
      configured.push("Zed");
    }
  }

  if (wants(targetAgent, "zcode")) {
    const zcodeDir = path.join(HOME, ".zcode");
    if (shouldConfigure(targetAgent, ["zcode"], zcodeDir)) {
      configureMcpJson(path.join(zcodeDir, "mcp.json"));
      installSkillTo(path.join(zcodeDir, "skills/codex-cua-jev"), skillOptions);
      configured.push("ZCode (Z.ai ADE)");
    }
  }

  if (wants(targetAgent, "pi", "picode")) {
    const piDir = path.join(HOME, ".pi");
    if (shouldConfigure(targetAgent, ["pi", "picode"], piDir)) {
      installSkillTo(path.join(piDir, "agent/skills/codex-cua-jev"), skillOptions);
      configureMcpJson(path.join(piDir, "agent/mcp.json"));
      configured.push("PiCode (Pi Coding Agent)");
    }
  }

  if (wants(targetAgent, "opencode")) {
    const opencodeDir = path.join(HOME, ".config/opencode");
    if (shouldConfigure(targetAgent, ["opencode"], opencodeDir)) {
      configureOpenCode(path.join(opencodeDir, "opencode.json"));
      installSkillTo(path.join(opencodeDir, "skills/codex-cua-jev"), skillOptions);
      configured.push("OpenCode");
    }
  }

  if (wants(targetAgent, "devin")) {
    const devinDir = path.join(HOME, ".config/devin");
    if (shouldConfigure(targetAgent, ["devin"], devinDir)) {
      configureMcpJson(path.join(devinDir, "mcp_config.json"));
      installSkillTo(path.join(devinDir, "skills/codex-cua-jev"), skillOptions);
      configured.push("Devin");
    }
  }

  if (wants(targetAgent, "antigravity")) {
    const antigravityDir = path.join(HOME, ".gemini/config");
    if (shouldConfigure(targetAgent, ["antigravity"], antigravityDir)) {
      configureMcpJson(path.join(antigravityDir, "mcp_config.json"));
      installSkillTo(path.join(antigravityDir, "skills/codex-cua-jev"), skillOptions);
      configured.push("Antigravity");
    }
  }

  io.log("--------------------------------------------------");
  if (configured.length > 0) {
    io.log("Successfully configured the following agents:");
    configured.forEach((name) => io.log(`  ✓ ${name}`));
    if (jevOption.source === "flag") {
      const configFile = setJevEnabled(jevOption.enabled, { home: HOME });
      io.log(`Jev optional module ${jevOption.enabled ? "enabled" : "disabled"} in ${configFile}`);
    }
    return configured;
  }

  throw new Error("No agent configuration targets were found. Install an agent first or pass a supported agent name explicitly.");
}

const isMain =
  typeof process !== "undefined" &&
  process.argv?.[1] &&
  fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1]);
if (isMain) {
  try {
    main();
    console.log("--------------------------------------------------\n");
  } catch (err) {
    console.error(`\n[codex-cua-jev] Setup failed: ${err.message}`);
    process.exit(1);
  }
}
