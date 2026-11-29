import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

function copyPackagingProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "package-project-"));
  for (const entry of ["bridge", "jev", "plugin-skills", "scripts"]) {
    fs.cpSync(path.join(REPO_ROOT, entry), path.join(root, entry), { recursive: true });
  }
  for (const entry of [".env.example", "package.json"]) {
    fs.copyFileSync(path.join(REPO_ROOT, entry), path.join(root, entry));
  }
  return root;
}

function runPackager(projectRoot, targetDir, home, args = []) {
  return spawnSync(process.execPath, [path.join(projectRoot, "scripts/package-plugin.mjs"), ...args], {
    env: { ...process.env, MINIMAX_PLUGINS_DIR: targetDir, HOME: home },
    encoding: "utf8",
  });
}

function fixture() {
  const projectRoot = copyPackagingProject();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "package-target-"));
  const targetDir = path.join(root, "plugin");
  const home = path.join(root, "home");
  fs.mkdirSync(home, { recursive: true });
  return { projectRoot, root, targetDir, home };
}

function cleanup({ projectRoot, root }) {
  fs.rmSync(projectRoot, { recursive: true, force: true });
  fs.rmSync(root, { recursive: true, force: true });
}

test("package-plugin creates a core-only package by default", () => {
  const fixturePaths = fixture();
  const { projectRoot, targetDir, home } = fixturePaths;
  fs.writeFileSync(path.join(projectRoot, ".env.local"), "TYPESAFE_API_KEY=secret-value\n");

  try {
    const result = runPackager(projectRoot, targetDir, home);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(path.join(targetDir, "bridge/server.mjs")), true);
    assert.equal(fs.existsSync(path.join(targetDir, "jev/decide.mjs")), false);
    assert.equal(fs.existsSync(path.join(targetDir, "skills/jev-use/SKILL.md")), false);
    assert.equal(fs.existsSync(path.join(targetDir, ".env.example")), false);
    assert.equal(fs.existsSync(path.join(targetDir, ".env.local")), false);

    const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, ".minimax-plugin/plugin.json"), "utf8"));
    assert.deepEqual(manifest.skills, ["skills/codex-computer-use/SKILL.md"]);
    assert.equal(manifest.description.includes("not installed"), true);

    const directSkill = fs.readFileSync(path.join(targetDir, "skills/codex-computer-use/SKILL.md"), "utf8");
    assert.equal(directSkill.includes("__PLUGIN_DIR__"), false);
    assert.match(result.stdout, /No TypeSafe API key is required/);
    assert.match(result.stdout, /--with-jev/);
  } finally {
    cleanup(fixturePaths);
  }
});

test("package-plugin --with-jev adds optional Jev files and keeps plaintext keys out", () => {
  const fixturePaths = fixture();
  const { projectRoot, targetDir, home } = fixturePaths;
  fs.writeFileSync(path.join(projectRoot, ".env.local"), "TYPESAFE_API_KEY=secret-value\n");

  try {
    const result = runPackager(projectRoot, targetDir, home, ["--with-jev"]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(path.join(targetDir, "jev/decide.mjs")), true);
    assert.equal(fs.existsSync(path.join(targetDir, "jev/loop.mjs")), true);
    assert.equal(fs.existsSync(path.join(targetDir, "jev/policy.mjs")), true);
    assert.equal(fs.existsSync(path.join(targetDir, "skills/jev-use/SKILL.md")), true);
    assert.equal(fs.existsSync(path.join(targetDir, ".env.example")), true);
    assert.equal(fs.existsSync(path.join(targetDir, ".env.local")), false);
    assert.equal(fs.readFileSync(path.join(targetDir, ".env.example"), "utf8").includes("secret-value"), false);

    const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, ".minimax-plugin/plugin.json"), "utf8"));
    assert.deepEqual(manifest.skills, ["skills/codex-computer-use/SKILL.md", "skills/jev-use/SKILL.md"]);
    const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
    assert.equal(manifest.version, packageJson.version);

    for (const skill of manifest.skills) {
      const content = fs.readFileSync(path.join(targetDir, skill), "utf8");
      assert.equal(content.includes("/path/to/codex-cua-jev"), false, skill);
      assert.equal(content.includes("__PLUGIN_DIR__"), false, skill);
    }

    const servers = JSON.parse(fs.readFileSync(path.join(targetDir, "servers.mcp.json"), "utf8"));
    assert.equal(servers.mcpServers["codex-computer-use"].command, process.execPath);
    assert.equal(servers.mcpServers["codex-computer-use"].args[0], path.join(targetDir, "bridge/server.mjs"));
    assert.match(result.stdout, /Optional Jev support is installed/);
  } finally {
    cleanup(fixturePaths);
  }
});

test("package-plugin convergence adds and removes optional Jev files across repeated runs", () => {
  const fixturePaths = fixture();
  const { projectRoot, targetDir, home } = fixturePaths;
  try {
    const enabled = runPackager(projectRoot, targetDir, home, ["--with-jev"]);
    assert.equal(enabled.status, 0, enabled.stderr);
    assert.equal(fs.existsSync(path.join(targetDir, "jev/loop.mjs")), true);

    const persisted = runPackager(projectRoot, targetDir, home);
    assert.equal(persisted.status, 0, persisted.stderr);
    assert.equal(fs.existsSync(path.join(targetDir, "jev/loop.mjs")), true);

    const disabled = runPackager(projectRoot, targetDir, home, ["--without-jev"]);
    assert.equal(disabled.status, 0, disabled.stderr);
    assert.equal(fs.existsSync(path.join(targetDir, "jev/loop.mjs")), false);
    assert.equal(fs.existsSync(path.join(targetDir, "skills/jev-use/SKILL.md")), false);
    assert.equal(fs.existsSync(path.join(targetDir, ".env.example")), false);

    const remainsOff = runPackager(projectRoot, targetDir, home);
    assert.equal(remainsOff.status, 0, remainsOff.stderr);
    assert.equal(fs.existsSync(path.join(targetDir, "jev/loop.mjs")), false);
  } finally {
    cleanup(fixturePaths);
  }
});

test("package-plugin refuses to run over an existing plaintext key copy", () => {
  const fixturePaths = fixture();
  const { projectRoot, targetDir, home } = fixturePaths;
  fs.mkdirSync(targetDir, { recursive: true });
  fs.writeFileSync(path.join(targetDir, ".env.local"), "TYPESAFE_API_KEY=old-copy\n");

  try {
    const result = runPackager(projectRoot, targetDir, home);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Refusing to package/);
    assert.match(result.stderr, /Move it to/);
    assert.equal(fs.readFileSync(path.join(targetDir, ".env.local"), "utf8"), "TYPESAFE_API_KEY=old-copy\n");
  } finally {
    cleanup(fixturePaths);
  }
});
