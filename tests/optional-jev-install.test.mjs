import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const INSTALL_SKILL = path.join(REPO_ROOT, "scripts/install-skill.mjs");
const SETUP_SCRIPT = path.join(REPO_ROOT, "scripts/setup-agents.mjs");

function tmpHome(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runScript(script, args, home, extraEnv = {}) {
  return spawnSync(process.execPath, [script, ...args], {
    env: { ...process.env, HOME: home, PATH: "/nonexistent", ...extraEnv },
    encoding: "utf8",
  });
}

function prepareClaudeSkillParent(home) {
  fs.mkdirSync(path.join(home, ".claude/skills"), { recursive: true });
}

function optionalReference(home) {
  return path.join(home, ".claude/skills/codex-cua-jev/references/jev-loop.md");
}

test("install-skill excludes the Jev reference by default, adds it with --with-jev, and removes it with --without-jev", () => {
  const home = tmpHome("install-skill-optional-");
  try {
    prepareClaudeSkillParent(home);

    const initial = runScript(INSTALL_SKILL, [], home);
    assert.equal(initial.status, 0, initial.stderr);
    assert.equal(fs.existsSync(optionalReference(home)), false);
    const coreSkill = fs.readFileSync(path.join(home, ".claude/skills/codex-cua-jev/SKILL.md"), "utf8");
    assert.match(coreSkill, /not enabled by default/);
    assert.match(coreSkill, /--with-jev/);

    const enabled = runScript(INSTALL_SKILL, ["--with-jev"], home);
    assert.equal(enabled.status, 0, enabled.stderr);
    assert.equal(fs.existsSync(optionalReference(home)), true);
    assert.equal(fs.readFileSync(optionalReference(home), "utf8").includes("/path/to/codex-cua-jev"), false);

    const persisted = runScript(INSTALL_SKILL, [], home);
    assert.equal(persisted.status, 0, persisted.stderr);
    assert.equal(fs.existsSync(optionalReference(home)), true);

    const disabled = runScript(INSTALL_SKILL, ["--without-jev"], home);
    assert.equal(disabled.status, 0, disabled.stderr);
    assert.equal(fs.existsSync(optionalReference(home)), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("setup-agents persists the Jev choice and applies it to later default runs", () => {
  const home = tmpHome("setup-optional-");
  try {
    const enabled = runScript(SETUP_SCRIPT, ["cursor", "--with-jev"], home);
    assert.equal(enabled.status, 0, enabled.stderr);
    const reference = path.join(home, ".cursor/skills/codex-cua-jev/references/jev-loop.md");
    assert.equal(fs.existsSync(reference), true);

    const persisted = runScript(SETUP_SCRIPT, ["cursor"], home);
    assert.equal(persisted.status, 0, persisted.stderr);
    assert.equal(fs.existsSync(reference), true);

    const disabled = runScript(SETUP_SCRIPT, ["cursor", "--without-jev"], home);
    assert.equal(disabled.status, 0, disabled.stderr);
    assert.equal(fs.existsSync(reference), false);

    const remainsOff = runScript(SETUP_SCRIPT, ["cursor"], home);
    assert.equal(remainsOff.status, 0, remainsOff.stderr);
    assert.equal(fs.existsSync(reference), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("setup-agents passes the explicit Jev choice through to the MiniMax plugin packager", () => {
  const home = tmpHome("setup-minimax-jev-");
  const pluginDir = path.join(home, "plugin-output");
  try {
    const enabled = runScript(SETUP_SCRIPT, ["minimax", "--with-jev"], home, { MINIMAX_PLUGINS_DIR: pluginDir });
    assert.equal(enabled.status, 0, enabled.stderr);
    assert.equal(fs.existsSync(path.join(pluginDir, "jev/loop.mjs")), true);
    assert.equal(fs.existsSync(path.join(pluginDir, "skills/jev-use/SKILL.md")), true);

    const disabled = runScript(SETUP_SCRIPT, ["minimax", "--without-jev"], home, { MINIMAX_PLUGINS_DIR: pluginDir });
    assert.equal(disabled.status, 0, disabled.stderr);
    assert.equal(fs.existsSync(path.join(pluginDir, "jev/loop.mjs")), false);
    assert.equal(fs.existsSync(path.join(pluginDir, "skills/jev-use/SKILL.md")), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});
