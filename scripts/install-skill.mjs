#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SKILL_SRC_DIR = path.join(REPO_ROOT, "skill");

const home = os.homedir();
const targets = [
  path.join(home, ".claude/skills/codex-cua-jev"),
  path.join(home, ".codex/skills/codex-cua-jev"),
  path.join(home, ".agents/skills/codex-cua-jev"),
];

function copyTreeContents(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const dstPath = path.join(dst, entry.name);
    if (entry.isDirectory()) copyTreeContents(srcPath, dstPath);
    else if (entry.isFile()) fs.copyFileSync(srcPath, dstPath);
  }
}

function installSkill(target) {
  copyTreeContents(SKILL_SRC_DIR, target);
  const targetSkill = path.join(target, "SKILL.md");
  const content = fs.readFileSync(targetSkill, "utf8");
  fs.writeFileSync(targetSkill, content.replace(/\/path\/to\/codex-cua-jev/g, REPO_ROOT));
}

console.log("[Install Skill] Installing skill across detected agent directories...");
let installed = 0;
for (const target of targets) {
  const parent = path.dirname(target);
  if (fs.existsSync(parent)) {
    installSkill(target);
    installed += 1;
    console.log(`  ✓ Installed to ${target}`);
  }
}

if (installed === 0) {
  console.error("[Install Skill] No supported agent skill directories were found. Nothing was installed.");
  process.exit(1);
}

console.log(`\n[Success] Skill installed to ${installed} director${installed === 1 ? "y" : "ies"}.`);
