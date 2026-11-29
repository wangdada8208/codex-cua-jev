#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { resolveJevOption, setJevEnabled } from "./jev-option.mjs";
import { installSkill } from "./skill-installer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SKILL_SRC_DIR = path.join(REPO_ROOT, "skill");

const home = process.env.HOME || os.homedir();
const targets = [
  path.join(home, ".claude/skills/codex-cua-jev"),
  path.join(home, ".codex/skills/codex-cua-jev"),
  path.join(home, ".agents/skills/codex-cua-jev"),
];

const argv = process.argv.slice(2);
const jevOption = resolveJevOption({ argv, env: process.env, home });
console.log("[Install Skill] Installing skill across detected agent directories...");
console.log(`[Install Skill] Jev optional module: ${jevOption.enabled ? "enabled" : "disabled"} (${jevOption.source})`);
let installed = 0;
for (const target of targets) {
  const parent = path.dirname(target);
  if (fs.existsSync(parent)) {
    installSkill({
      sourceDir: SKILL_SRC_DIR,
      targetDir: target,
      repoRoot: REPO_ROOT,
      withJev: jevOption.enabled,
    });
    installed += 1;
    console.log(`  ✓ Installed to ${target}`);
  }
}

if (installed === 0) {
  console.error("[Install Skill] No supported agent skill directories were found. Nothing was installed.");
  process.exit(1);
}

if (jevOption.source === "flag") {
  const configFile = setJevEnabled(jevOption.enabled, { home });
  console.log(`[Install Skill] Jev optional module ${jevOption.enabled ? "enabled" : "disabled"} in ${configFile}`);
}

console.log(`\n[Success] Skill installed to ${installed} director${installed === 1 ? "y" : "ies"}.`);
