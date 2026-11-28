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

function runPackager(projectRoot, targetDir, home) {
  return spawnSync(process.execPath, [path.join(projectRoot, "scripts/package-plugin.mjs")], {
    env: { ...process.env, MINIMAX_PLUGINS_DIR: targetDir, HOME: home },
    encoding: "utf8",
  });
}

test("package-plugin does not copy .env.local and generated skills contain a real plugin path", () => {
  const projectRoot = copyPackagingProject();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "package-target-"));
  const targetDir = path.join(root, "plugin");
  const home = path.join(root, "home");
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(projectRoot, ".env.local"), "TYPESAFE_API_KEY=secret-value\n");

  try {
    const result = runPackager(projectRoot, targetDir, home);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(path.join(targetDir, ".env.local")), false);
    assert.equal(fs.readFileSync(path.join(targetDir, ".env.example"), "utf8").includes("secret-value"), false);

    const directSkill = fs.readFileSync(path.join(targetDir, "skills/codex-computer-use/SKILL.md"), "utf8");
    const loopSkill = fs.readFileSync(path.join(targetDir, "skills/jev-use/SKILL.md"), "utf8");
    assert.notEqual(directSkill, loopSkill);
    for (const content of [directSkill, loopSkill]) {
      assert.equal(content.includes("/path/to/codex-cua-jev"), false);
      assert.equal(content.includes("__PLUGIN_DIR__"), false);
      assert.ok(content.includes(targetDir), "skill must contain the real plugin directory");
    }

    const manifest = JSON.parse(fs.readFileSync(path.join(targetDir, ".minimax-plugin/plugin.json"), "utf8"));
    const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
    assert.equal(manifest.version, packageJson.version);
    const servers = JSON.parse(fs.readFileSync(path.join(targetDir, "servers.mcp.json"), "utf8"));
    assert.equal(servers.mcpServers["codex-computer-use"].command, process.execPath);
    assert.equal(servers.mcpServers["codex-computer-use"].args[0], path.join(targetDir, "bridge/server.mjs"));
  } finally {
    fs.rmSync(projectRoot, { recursive: true, force: true });
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("package-plugin refuses to run over an existing plaintext key copy", () => {
  const projectRoot = copyPackagingProject();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "package-existing-env-"));
  const targetDir = path.join(root, "plugin");
  const home = path.join(root, "home");
  fs.mkdirSync(targetDir, { recursive: true });
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(targetDir, ".env.local"), "TYPESAFE_API_KEY=old-copy\n");

  try {
    const result = runPackager(projectRoot, targetDir, home);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Refusing to package/);
    assert.match(result.stderr, /Move it to/);
    assert.equal(fs.readFileSync(path.join(targetDir, ".env.local"), "utf8"), "TYPESAFE_API_KEY=old-copy\n");
  } finally {
    fs.rmSync(projectRoot, { recursive: true, force: true });
    fs.rmSync(root, { recursive: true, force: true });
  }
});
