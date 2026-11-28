import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SETUP_SCRIPT = path.join(REPO_ROOT, "scripts/setup-agents.mjs");
const BRIDGE_PATH = path.join(REPO_ROOT, "bridge/server.mjs");

function home() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "setup-matrix-"));
}
function run(homeDir, target, env = {}) {
  return spawnSync(process.execPath, [SETUP_SCRIPT, target], {
    env: { ...process.env, HOME: homeDir, PATH: "/nonexistent", ...env },
    encoding: "utf8",
  });
}

test("standard agent writers create or update their expected files", () => {
  const cases = [
    ["codex", ".codex/config.toml", (text) => text.includes(process.execPath) && text.includes(BRIDGE_PATH)],
    ["windsurf", ".codeium/windsurf/mcp_config.json", (text) => JSON.parse(text).mcpServers["codex-computer-use"].command === process.execPath],
    ["roo", "Library/Application Support/Code/User/globalStorage/rooveterinaryinc.roo-cline/settings/cline_mcp_settings.json", (text) => JSON.parse(text).mcpServers["codex-computer-use"].command === process.execPath],
    ["zed", ".config/zed/settings.json", (text) => JSON.parse(text).context_servers["codex-computer-use"].command.path === process.execPath],
    ["zcode", ".zcode/mcp.json", (text) => JSON.parse(text).mcpServers["codex-computer-use"].command === process.execPath],
    ["picode", ".pi/agent/mcp.json", (text) => JSON.parse(text).mcpServers["codex-computer-use"].command === process.execPath],
  ];
  for (const [target, rel, check] of cases) {
    const dir = home();
    try {
      const result = run(dir, target);
      assert.equal(result.status, 0, `${target}: ${result.stderr}`);
      assert.equal(check(fs.readFileSync(path.join(dir, rel), "utf8")), true, target);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("codex TOML writer updates a stale project section instead of keeping old paths", () => {
  const dir = home();
  try {
    const file = path.join(dir, ".codex/config.toml");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '[mcp_servers.codex-computer-use]\ncommand = "node"\nargs = ["/old/path"]\n\n[other]\nvalue = 1\n');
    const result = run(dir, "codex");
    assert.equal(result.status, 0, result.stderr);
    const text = fs.readFileSync(file, "utf8");
    assert.equal(text.includes('command = "node"'), false);
    assert.equal(text.includes("/old/path"), false);
    assert.equal(text.includes("[other]"), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("Claude registration uses user scope and verifies the registration", () => {
  const dir = home();
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  const log = path.join(dir, "claude-args.log");
  fs.writeFileSync(
    path.join(bin, "claude"),
    `#!/bin/sh\necho "$@" >> ${log}\nexit 0\n`,
    { mode: 0o755 }
  );
  try {
    const result = run(dir, "claude", { PATH: `${bin}:/usr/bin:/bin` });
    assert.equal(result.status, 0, result.stderr);
    const calls = fs.readFileSync(log, "utf8");
    assert.match(calls, /mcp add -s user codex-computer-use --/);
    assert.match(calls, /mcp get codex-computer-use/);
    assert.ok(fs.existsSync(path.join(dir, ".claude/skills/codex-cua-jev/SKILL.md")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
