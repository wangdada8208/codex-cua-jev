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
const INSTALL_SCRIPT = path.join(REPO_ROOT, "scripts/install.sh");

function tmpdir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runSetup(home, target, extraEnv = {}) {
  return spawnSync(process.execPath, [SETUP_SCRIPT, target], {
    env: { ...process.env, HOME: home, PATH: "/nonexistent", ...extraEnv },
    encoding: "utf8",
  });
}

test("setup-agents refuses to overwrite corrupt JSON and leaves it unchanged", () => {
  const home = tmpdir("setup-corrupt-");
  try {
    const cursorDir = path.join(home, ".cursor");
    fs.mkdirSync(cursorDir, { recursive: true });
    const configPath = path.join(cursorDir, "mcp.json");
    fs.writeFileSync(configPath, '{ "mcpServers": broken,\n');

    const result = runSetup(home, "cursor");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Invalid JSON/);
    assert.match(result.stderr, /mcp\.json/);
    assert.equal(fs.readFileSync(configPath, "utf8"), '{ "mcpServers": broken,\n');
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("setup-agents writes Cursor JSON atomically, creates a backup, and installs references", () => {
  const home = tmpdir("setup-cursor-");
  try {
    const cursorDir = path.join(home, ".cursor");
    fs.mkdirSync(cursorDir, { recursive: true });
    const configPath = path.join(cursorDir, "mcp.json");
    fs.writeFileSync(configPath, JSON.stringify({ existing: { keep: true } }));

    const result = runSetup(home, "cursor");
    assert.equal(result.status, 0, result.stderr);
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    assert.equal(config.existing.keep, true);
    assert.equal(config.mcpServers["codex-computer-use"].command, process.execPath);
    assert.equal(config.mcpServers["codex-computer-use"].args[0], path.join(REPO_ROOT, "bridge/server.mjs"));

    const backups = fs.readdirSync(cursorDir).filter((name) => name.startsWith("mcp.json.bak."));
    assert.equal(backups.length, 1);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(cursorDir, backups[0]), "utf8")), { existing: { keep: true } });

    const skillDir = path.join(cursorDir, "skills/codex-cua-jev");
    assert.ok(fs.existsSync(path.join(skillDir, "SKILL.md")));
    assert.ok(fs.existsSync(path.join(skillDir, "references/agents-setup.md")));
    assert.ok(fs.existsSync(path.join(skillDir, "references/plugin-guide.md")));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("setup-agents rejects unknown targets and reports failure when nothing was configured", () => {
  const home = tmpdir("setup-empty-");
  try {
    const unknown = runSetup(home, "not-an-agent");
    assert.notEqual(unknown.status, 0);
    assert.match(unknown.stderr, /Unknown agent target/);

    const none = runSetup(home, "all");
    assert.notEqual(none.status, 0);
    assert.match(none.stderr, /No agent configuration targets/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("setup-agents writes OpenCode, Devin, and Antigravity configurations in isolated homes", () => {
  for (const target of ["opencode", "devin", "antigravity"]) {
    const home = tmpdir(`setup-${target}-`);
    try {
      const result = runSetup(home, target);
      assert.equal(result.status, 0, `${target}: ${result.stderr}`);
      if (target === "opencode") {
        const config = JSON.parse(fs.readFileSync(path.join(home, ".config/opencode/opencode.json"), "utf8"));
        assert.deepEqual(config.mcp.servers["codex-computer-use"].command, [process.execPath, path.join(REPO_ROOT, "bridge/server.mjs")]);
        assert.ok(fs.existsSync(path.join(home, ".config/opencode/skills/codex-cua-jev/SKILL.md")));
      } else if (target === "devin") {
        const config = JSON.parse(fs.readFileSync(path.join(home, ".config/devin/mcp_config.json"), "utf8"));
        assert.equal(config.mcpServers["codex-computer-use"].command, process.execPath);
        assert.ok(fs.existsSync(path.join(home, ".config/devin/skills/codex-cua-jev/SKILL.md")));
      } else {
        const config = JSON.parse(fs.readFileSync(path.join(home, ".gemini/config/mcp_config.json"), "utf8"));
        assert.equal(config.mcpServers["codex-computer-use"].command, process.execPath);
        assert.ok(fs.existsSync(path.join(home, ".gemini/config/skills/codex-cua-jev/SKILL.md")));
      }
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  }
});

test("install.sh refuses an existing non-empty non-git directory without deleting contents", () => {
  const root = tmpdir("install-protect-");
  try {
    const bin = path.join(root, "bin");
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, "uname"), "#!/bin/sh\necho Darwin\n", { mode: 0o755 });
    fs.writeFileSync(
      path.join(bin, "node"),
      "#!/bin/sh\nif [ \"$1\" = \"-v\" ]; then echo v20.11.0; exit 0; fi\nexit 0\n",
      { mode: 0o755 }
    );

    const installDir = path.join(root, "important-data");
    fs.mkdirSync(installDir);
    fs.writeFileSync(path.join(installDir, "keep.txt"), "do not delete");

    const result = spawnSync("bash", [INSTALL_SCRIPT], {
      env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, HOME: root, CODEX_CUA_JEV_DIR: installDir },
      encoding: "utf8",
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /exists and is not empty|Refusing to remove/);
    assert.equal(fs.readFileSync(path.join(installDir, "keep.txt"), "utf8"), "do not delete");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("install.sh documents a pinned install ref instead of floating main", () => {
  const content = fs.readFileSync(INSTALL_SCRIPT, "utf8");
  assert.match(content, /--with-jev/);
  assert.match(content, /--without-jev/);
  assert.match(content, /CODEX_CUA_JEV_REF:-v1\.2\.0/);
  assert.match(content, /scripts\/jev-option\.mjs/);
  assert.equal(content.includes("Library/Application Support/codex-cua-jev/config.json"), false);
  assert.equal(content.includes("rm -rf"), false);
  assert.equal(content.includes("git pull --ff-only || true"), false);
});

test(
  "install.sh completes first install, repeat update, and conflict protection with macOS /bin/bash",
  { skip: process.platform !== "darwin" },
  () => {
    const root = tmpdir("install-darwin-");
    const git = (args, cwd) => {
      const result = spawnSync("git", args, { cwd, encoding: "utf8" });
      assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
      return result.stdout.trim();
    };
    try {
      const sourceRepo = path.join(root, "source-repo");
      fs.mkdirSync(sourceRepo, { recursive: true });
      const archive = spawnSync(
        "sh",
        ["-c", 'git -C "$1" archive HEAD | tar -x -C "$2"', "sh", REPO_ROOT, sourceRepo],
        { encoding: "utf8" }
      );
      assert.equal(archive.status, 0, archive.stderr);
      git(["init"], sourceRepo);
      git(["add", "-A"], sourceRepo);
      git(["-c", "user.name=Installer Test", "-c", "user.email=installer-test@example.invalid", "commit", "-m", "installer fixture"], sourceRepo);
      git(["tag", "v1.2.0", "HEAD"], sourceRepo);

      const home = path.join(root, "home");
      const installDir = path.join(root, "install");
      fs.mkdirSync(home, { recursive: true });
      const env = {
        ...process.env,
        HOME: home,
        CODEX_CUA_JEV_REPO: sourceRepo,
        CODEX_CUA_JEV_REF: "v1.2.0",
        CODEX_CUA_JEV_DIR: installDir,
      };
      const bashVersion = spawnSync("/bin/bash", ["-lc", 'echo "$BASH_VERSION"'], { encoding: "utf8" }).stdout.trim();
      assert.match(bashVersion, /^3\.2\./);

      const first = spawnSync("/bin/bash", [INSTALL_SCRIPT, "cursor"], { env, encoding: "utf8" });
      assert.equal(first.status, 0, `first install failed\nstdout:\n${first.stdout}\nstderr:\n${first.stderr}`);
      assert.ok(fs.existsSync(path.join(installDir, ".git")));
      assert.ok(fs.existsSync(path.join(installDir, "bridge/server.mjs")));
      const homeFiles = [];
      const collect = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          homeFiles.push(path.relative(home, full));
          if (entry.isDirectory()) collect(full);
        }
      };
      collect(home);
      assert.ok(
        fs.existsSync(path.join(home, ".cursor/mcp.json")),
        `missing isolated Cursor config; HOME=${home}; files=${homeFiles.join(",") || "none"}
stdout:
${first.stdout}
stderr:
${first.stderr}`
      );
      assert.match(first.stdout, /Installation Complete/);
      const optionalReference = path.join(home, ".cursor/skills/codex-cua-jev/references/jev-loop.md");
      assert.equal(fs.existsSync(optionalReference), false);
      assert.match(first.stdout, /Jev optional module: not enabled/);

      const second = spawnSync("/bin/bash", [INSTALL_SCRIPT, "cursor", "--with-jev"], { env, encoding: "utf8" });
      assert.equal(second.status, 0, `repeat update failed\nstdout:\n${second.stdout}\nstderr:\n${second.stderr}`);
      assert.match(second.stdout, /Updating existing installation/);
      assert.match(second.stdout, /Installation Complete/);
      assert.match(second.stdout, /Jev optional module: enabled/);
      assert.equal(fs.existsSync(optionalReference), true);

      const disabled = spawnSync("/bin/bash", [INSTALL_SCRIPT, "cursor", "--without-jev"], { env, encoding: "utf8" });
      assert.equal(disabled.status, 0, `disable update failed\nstdout:\n${disabled.stdout}\nstderr:\n${disabled.stderr}`);
      assert.equal(fs.existsSync(optionalReference), false);
      assert.match(disabled.stdout, /Jev optional module: not enabled/);

      const uppercaseEnv = spawnSync("/bin/bash", [INSTALL_SCRIPT, "cursor"], {
        env: { ...env, CODEX_CUA_JEV_ENABLED: "TRUE" },
        encoding: "utf8",
      });
      assert.equal(uppercaseEnv.status, 0, `uppercase env update failed\nstdout:\n${uppercaseEnv.stdout}\nstderr:\n${uppercaseEnv.stderr}`);
      assert.match(uppercaseEnv.stdout, /Jev optional module: enabled/);
      assert.equal(fs.existsSync(optionalReference), true);

      const conflictDir = path.join(root, "conflict");
      fs.mkdirSync(conflictDir);
      fs.writeFileSync(path.join(conflictDir, "keep.txt"), "do not delete");
      const conflict = spawnSync("/bin/bash", [INSTALL_SCRIPT, "cursor"], {
        env: { ...env, CODEX_CUA_JEV_DIR: conflictDir },
        encoding: "utf8",
      });
      assert.notEqual(conflict.status, 0);
      assert.match(conflict.stderr, /exists and is not empty|Refusing to remove/);
      assert.equal(fs.readFileSync(path.join(conflictDir, "keep.txt"), "utf8"), "do not delete");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
);
