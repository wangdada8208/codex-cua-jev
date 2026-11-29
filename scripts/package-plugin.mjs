#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { userEnvFile } from "../bridge/env.mjs";
import { resolveJevOption, setJevEnabled } from "./jev-option.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const PACKAGE_JSON = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));

const home = process.env.HOME || os.homedir();
const argv = process.argv.slice(2);
const jevOption = resolveJevOption({ argv, env: process.env, home });
const withJev = jevOption.enabled;

const targetDir =
  process.env.MINIMAX_PLUGINS_DIR ||
  path.join(home, ".minimax/plugins/codex-computer-use");

console.log(`[Package Plugin] Target directory: ${targetDir}`);
console.log(`[Package Plugin] Jev optional module: ${withJev ? "enabled" : "disabled"} (${jevOption.source})`);

if (fs.existsSync(path.join(targetDir, ".env.local"))) {
  console.error(`\n[Package Plugin] Refusing to package because a plaintext key file already exists at:`);
  console.error(`  ${path.join(targetDir, ".env.local")}`);
  console.error(`Move it to ${userEnvFile()} with mode 600, delete the copy in the plugin directory, then rerun.`);
  process.exit(1);
}

fs.mkdirSync(path.join(targetDir, ".minimax-plugin"), { recursive: true });
fs.mkdirSync(path.join(targetDir, "bridge"), { recursive: true });
fs.mkdirSync(path.join(targetDir, "skills/codex-computer-use"), { recursive: true });
if (withJev) {
  fs.mkdirSync(path.join(targetDir, "jev"), { recursive: true });
  fs.mkdirSync(path.join(targetDir, "skills/jev-use"), { recursive: true });
}

function copyFile(relSrc, relDst = relSrc) {
  const src = path.join(REPO_ROOT, relSrc);
  const dst = path.join(targetDir, relDst);
  if (!fs.existsSync(src)) throw new Error(`required source file is missing: ${src}`);
  fs.copyFileSync(src, dst);
  console.log(`  ✓ Copied ${relSrc} -> ${relDst}`);
}

function copyDir(relSrc, relDst = relSrc) {
  const src = path.join(REPO_ROOT, relSrc);
  const dst = path.join(targetDir, relDst);
  if (!fs.existsSync(src)) throw new Error(`required source directory is missing: ${src}`);
  fs.cpSync(src, dst, { recursive: true });
  console.log(`  ✓ Copied dir ${relSrc} -> ${relDst}`);
}

function removeOptionalJevFiles() {
  for (const relative of ["jev", "skills/jev-use", ".env.example"]) {
    fs.rmSync(path.join(targetDir, relative), { recursive: true, force: true });
  }
}

copyFile("bridge/server.mjs");
copyFile("bridge/detect-paths.mjs");
copyFile("bridge/elicitation.mjs");
copyFile("bridge/env.mjs");
if (withJev) {
  copyDir("jev");
  copyFile(".env.example");
} else {
  removeOptionalJevFiles();
}

function copyIconIfPresent(source, targetName) {
  if (!source || !fs.existsSync(source)) return false;
  fs.copyFileSync(source, path.join(targetDir, targetName));
  return true;
}

function prepareIcons() {
  const builtinIcon = path.join(
    home,
    ".minimax/.builtin-skills/plugin-creator/assets/category-icons/productivity/productivity-1.png"
  );
  const builtinDarkIcon = path.join(
    home,
    ".minimax/.builtin-skills/plugin-creator/assets/category-icons-dark/productivity/productivity-1.png"
  );

  const fields = {};
  const targetIcon = path.join(targetDir, "icon.png");
  const targetDarkIcon = path.join(targetDir, "icon-dark.png");

  if (fs.existsSync(targetIcon) || copyIconIfPresent(builtinIcon, "icon.png")) fields.icon = "icon.png";
  if (fs.existsSync(targetDarkIcon) || copyIconIfPresent(builtinDarkIcon, "icon-dark.png")) fields.darkIcon = "icon-dark.png";
  return fields;
}

const iconFields = prepareIcons();
const skills = ["skills/codex-computer-use/SKILL.md"];
if (withJev) skills.push("skills/jev-use/SKILL.md");

const pluginJson = {
  schemaVersion: 1,
  name: "codex-computer-use",
  displayName: "Codex Computer Use",
  version: PACKAGE_JSON.version,
  description: withJev
    ? "Native macOS Computer Use through Codex CUA, with optional TypeSafe Jev decision support installed."
    : "Native macOS Computer Use through Codex CUA. TypeSafe Jev decision support is optional and is not installed.",
  author: "wangdada8208",
  ...iconFields,
  category: "Productivity",
  exampleQueries: [
    "Open Calculator and calculate 125 * 8",
    "Switch Calendar to previous month",
    "Inspect visible controls in active app",
  ],
  apps: [],
  mcpServers: ["servers.mcp.json"],
  skills,
};

fs.writeFileSync(
  path.join(targetDir, ".minimax-plugin/plugin.json"),
  JSON.stringify(pluginJson, null, 2) + "\n"
);
console.log("  ✓ Generated .minimax-plugin/plugin.json");

const serversMcpJson = {
  schemaVersion: 1,
  mcpServers: {
    "codex-computer-use": {
      type: "stdio",
      command: process.execPath,
      args: [path.join(targetDir, "bridge/server.mjs")],
      description: "Codex CUA MCP stdio server with configurable elicitation and cursor cleanup.",
      timeout: 60000,
    },
  },
};

fs.writeFileSync(
  path.join(targetDir, "servers.mcp.json"),
  JSON.stringify(serversMcpJson, null, 2) + "\n"
);
console.log("  ✓ Generated servers.mcp.json");

function writePluginSkill(sourceRelPath, targetRelPath) {
  const src = path.join(REPO_ROOT, sourceRelPath);
  const dst = path.join(targetDir, targetRelPath);
  if (!fs.existsSync(src)) throw new Error(`required skill template is missing: ${src}`);
  const content = fs.readFileSync(src, "utf8").replaceAll("__PLUGIN_DIR__", targetDir);
  fs.writeFileSync(dst, content);
  console.log(`  ✓ Generated skill ${targetRelPath}`);
}

writePluginSkill("plugin-skills/codex-computer-use.md", "skills/codex-computer-use/SKILL.md");
if (withJev) writePluginSkill("plugin-skills/jev-use.md", "skills/jev-use/SKILL.md");

function validatePackage() {
  const requiredFiles = [
    ".minimax-plugin/plugin.json",
    "servers.mcp.json",
    "bridge/server.mjs",
    "bridge/detect-paths.mjs",
    "bridge/elicitation.mjs",
    "bridge/env.mjs",
    "skills/codex-computer-use/SKILL.md",
  ];
  if (withJev) {
    requiredFiles.push(
      "jev/decide.mjs",
      "jev/loop.mjs",
      "jev/policy.mjs",
      "skills/jev-use/SKILL.md",
      ".env.example"
    );
  }
  const missing = requiredFiles.filter((file) => !fs.existsSync(path.join(targetDir, file)));
  if (missing.length) throw new Error(`package integrity check failed; missing: ${missing.join(", ")}`);

  if (!withJev) {
    const unexpected = ["jev/decide.mjs", "skills/jev-use/SKILL.md", ".env.example"].filter((file) =>
      fs.existsSync(path.join(targetDir, file))
    );
    if (unexpected.length) throw new Error(`core-only package still contains optional Jev files: ${unexpected.join(", ")}`);
  }

  const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, ".minimax-plugin/plugin.json"), "utf8"));
  if (manifest.version !== PACKAGE_JSON.version) throw new Error("plugin manifest version does not match package.json");
  if (!withJev && manifest.skills.some((skill) => skill.includes("jev-use"))) {
    throw new Error("core-only plugin manifest must not reference the Jev skill");
  }
  for (const field of ["icon", "darkIcon"]) {
    if (manifest[field] && !fs.existsSync(path.join(targetDir, manifest[field]))) {
      throw new Error(`manifest references missing icon: ${manifest[field]}`);
    }
  }

  for (const skill of manifest.skills) {
    const content = fs.readFileSync(path.join(targetDir, skill), "utf8");
    if (content.includes("/path/to/codex-cua-jev") || content.includes("__PLUGIN_DIR__")) {
      throw new Error(`skill placeholder was not replaced in ${skill}`);
    }
  }

  if (fs.existsSync(path.join(targetDir, ".env.local"))) {
    throw new Error("plaintext .env.local must not be present in the packaged plugin");
  }
}

validatePackage();

if (jevOption.source === "flag") {
  const configFile = setJevEnabled(withJev, { home });
  console.log(`  ✓ Jev optional module ${withJev ? "enabled" : "disabled"} in ${configFile}`);
}

console.log("\n[Success] MiniMax Code plugin successfully packaged and validated at:");
console.log(`  ${targetDir}`);
if (withJev) {
  console.log("\nOptional Jev support is installed. Configure TYPESAFE_API_KEY in your environment or in:");
  console.log(`  ${userEnvFile()}`);
} else {
  console.log("\nCore desktop control is installed without Jev. No TypeSafe API key is required.");
  console.log("To add the optional Jev loop later, run:");
  console.log("  npm run package-plugin -- --with-jev");
}
