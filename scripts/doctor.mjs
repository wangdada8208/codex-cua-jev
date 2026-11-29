#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { getResolvedPaths, validatePaths } from "../bridge/detect-paths.mjs";
import { loadConfiguredApiKey, userEnvFile } from "../bridge/env.mjs";
import { resolveJevOption } from "./jev-option.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const BRIDGE_PATH = path.join(REPO_ROOT, "bridge/server.mjs");

function commandExists(command) {
  try {
    execFileSync(command, ["--version"], { stdio: "ignore", timeout: 1_000 });
    return true;
  } catch {
    return false;
  }
}

function executable(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function readBundleVersion(appBundle) {
  const plist = path.join(appBundle, "Contents/Info.plist");
  if (!fs.existsSync(plist)) return null;
  try {
    return execFileSync("/usr/bin/plutil", ["-extract", "CFBundleShortVersionString", "raw", "-o", "-", plist], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 1_000,
    }).trim();
  } catch {}
  try {
    const xml = fs.readFileSync(plist, "utf8");
    const match = xml.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function checkKeyFilePermissions(filePath) {
  try {
    const mode = fs.statSync(filePath).mode & 0o777;
    return { exists: true, mode, private: (mode & 0o077) === 0 };
  } catch {
    return { exists: false, mode: null, private: false };
  }
}

function checkAccessibilityPermission() {
  if (process.platform !== "darwin") return { status: "unknown", detail: "not macOS" };
  try {
    execFileSync("osascript", ["-e", 'tell application "System Events" to count processes'], {
      stdio: "pipe",
      timeout: 2_000,
    });
    return { status: "ok", detail: "System Events probe succeeded" };
  } catch (err) {
    return {
      status: "fail",
      detail: "System Events probe failed",
      fix: "Open System Settings > Privacy & Security > Accessibility and grant permission to the terminal or agent that starts the bridge.",
    };
  }
}

function checkScreenRecordingPermission() {
  if (process.platform !== "darwin") return { status: "unknown", detail: "not macOS" };
  if (!commandExists("swift")) return { status: "unknown", detail: "swift is not available for the permission probe" };
  try {
    const out = execFileSync(
      "swift",
      ["-e", "import CoreGraphics; print(CGPreflightScreenCaptureAccess())"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 15_000 }
    ).trim();
    return out === "true"
      ? { status: "ok", detail: "CGPreflightScreenCaptureAccess returned true" }
      : {
          status: "fail",
          detail: "CGPreflightScreenCaptureAccess returned false",
          fix: "Open System Settings > Privacy & Security > Screen Recording and grant permission to the terminal or agent that starts the bridge.",
        };
  } catch {
    return { status: "unknown", detail: "screen recording probe could not run" };
  }
}

function waitForMessage(messages, id, timeoutMs, child) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = setInterval(() => {
      const found = messages.find((msg) => msg.id === id);
      if (found) {
        clearInterval(timer);
        resolve(found);
      } else if (Date.now() - started > timeoutMs) {
        clearInterval(timer);
        child.kill("SIGKILL");
        reject(new Error(`timed out waiting for MCP response id ${id}`));
      }
    }, 50);
  });
}

async function probeBridge() {
  const child = spawn(process.execPath, [BRIDGE_PATH], {
    stdio: ["pipe", "pipe", "pipe"],
    env: process.env,
  });
  const messages = [];
  const rl = readline.createInterface({ input: child.stdout });
  rl.on("line", (line) => {
    try {
      messages.push(JSON.parse(line));
    } catch {}
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");

  try {
    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: { elicitation: { form: {} } },
        clientInfo: { name: "codex-cua-jev-doctor", version: "1" },
      },
    });
    await waitForMessage(messages, 1, 8_000, child);
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: {
        name: "js",
        arguments: { code: "nodeRepl.write(await cua.getState({ emit: false }))" },
      },
    });
    const response = await waitForMessage(messages, 2, 10_000, child);
    if (response.result?.isError) throw new Error(response.result?.content?.map((c) => c.text).join(" ") || "js probe returned an error");
    return { status: "ok", detail: "MCP js probe succeeded" };
  } catch (err) {
    return {
      status: "fail",
      detail: `MCP js probe failed: ${err.message}${stderr ? `; ${stderr.trim().slice(0, 300)}` : ""}`,
      fix: "Check runtime paths, macOS privacy permissions, and whether ChatGPT.app or Codex Computer Use changed after an update.",
    };
  } finally {
    rl.close();
    if (!child.stdin.destroyed) child.stdin.end();
    setTimeout(() => {
      if (child.exitCode === null) child.kill("SIGKILL");
    }, 500).unref();
  }
}

function add(checks, name, status, detail, fix = "") {
  checks.push({ name, status, detail, fix });
}

export async function runDoctor({
  probe = true,
  jevOption = resolveJevOption({ env: process.env, home: process.env.HOME || os.homedir() }),
} = {}) {
  const checks = [];
  add(
    checks,
    "operating system",
    process.platform === "darwin" ? "ok" : "fail",
    process.platform === "darwin" ? `macOS ${os.release()}` : `found ${process.platform}; macOS is required`,
    "Run codex-cua-jev on macOS."
  );

  const nodeMajor = Number(process.versions.node.split(".")[0]);
  add(
    checks,
    "Node.js version",
    nodeMajor >= 20 ? "ok" : "fail",
    process.version,
    "Install Node.js 20 or newer."
  );

  const paths = getResolvedPaths();
  const validation = validatePaths(paths);
  add(
    checks,
    "runtime paths",
    validation.ok ? "ok" : "fail",
    validation.ok ? "all required runtime paths exist" : validation.missing.join("; "),
    "Install desktop ChatGPT.app and Codex Computer Use, then rerun doctor."
  );

  for (const [name, filePath] of [
    ["cua node executable", paths.nodeBin],
    ["node_repl executable", paths.nodeReplBin],
    ["SkyComputerUseClient executable", paths.skyClientBin],
  ]) {
    if (fs.existsSync(filePath)) {
      add(checks, name, executable(filePath) ? "ok" : "fail", filePath, `Run: chmod +x ${JSON.stringify(filePath)}`);
    }
  }

  const chatGptBundle = path.resolve(paths.cuaNodeBase, "../../..");
  const versions = {
    chatGpt: readBundleVersion(chatGptBundle),
    codexComputerUse: readBundleVersion(paths.skyApp),
  };
  add(
    checks,
    "runtime version fingerprint",
    versions.chatGpt || versions.codexComputerUse ? "warn" : "unknown",
    `ChatGPT.app=${versions.chatGpt || "unknown"}, Codex Computer Use=${versions.codexComputerUse || "unknown"}; no real-device compatibility matrix is bundled yet`,
    "Record the verified versions after testing on a real macOS installation."
  );

  if (!jevOption.enabled) {
    add(
      checks,
      "Jev optional module",
      "unknown",
      `not enabled; core desktop control does not require Jev${jevOption.configError ? `; config unreadable: ${jevOption.configError}` : ""}`,
      "To enable Jev, run scripts/setup-agents.mjs with --with-jev for your agent, or set CODEX_CUA_JEV_ENABLED=1."
    );
  } else {
    const jevFiles = ["jev/decide.mjs", "jev/loop.mjs", "jev/policy.mjs"];
    const missingJevFiles = jevFiles.filter((file) => !fs.existsSync(path.join(REPO_ROOT, file)));
    add(
      checks,
      "Jev decision files",
      missingJevFiles.length ? "fail" : "ok",
      missingJevFiles.length ? `missing: ${missingJevFiles.join(", ")}` : "optional decision and policy files exist",
      "Reinstall or package the optional Jev module with --with-jev."
    );

    const apiKey = loadConfiguredApiKey({ repoRoot: REPO_ROOT });
    add(
      checks,
      "Jev TypeSafe API key",
      apiKey ? "ok" : "fail",
      apiKey ? "key is configured" : `missing; expected in TYPESAFE_API_KEY or ${userEnvFile()}`,
      `Create ${userEnvFile()} with mode 600 or export TYPESAFE_API_KEY.`
    );

    for (const file of [userEnvFile(), path.join(REPO_ROOT, ".env.local")]) {
      const stat = checkKeyFilePermissions(file);
      if (stat.exists) {
        add(
          checks,
          `Jev key file permissions ${file}`,
          stat.private ? "ok" : "fail",
          `mode ${stat.mode?.toString(8)}`,
          `Run: chmod 600 ${JSON.stringify(file)}`
        );
      }
    }
  }

  const accessibility = checkAccessibilityPermission();
  add(checks, "Accessibility permission", accessibility.status, accessibility.detail, accessibility.fix || "");
  const screenRecording = checkScreenRecordingPermission();
  add(checks, "Screen Recording permission", screenRecording.status, screenRecording.detail, screenRecording.fix || "");

  if (probe && validation.ok && process.platform === "darwin") {
    const result = await probeBridge();
    add(checks, "MCP js startup probe", result.status, result.detail, result.fix || "");
  } else {
    add(checks, "MCP js startup probe", "unknown", "skipped because the platform or runtime paths are incomplete");
  }

  return checks;
}

function summarize(checks) {
  return {
    total: checks.length,
    failed: checks.filter((check) => check.status === "fail").length,
    warningsOrUnknown: checks.filter((check) => check.status === "warn" || check.status === "unknown").length,
    ok: checks.filter((check) => check.status === "ok").length,
  };
}

function exitCode(checks) {
  return summarize(checks).failed > 0 ? 1 : 0;
}

function printReport(checks) {
  console.log("codex-cua-jev doctor");
  console.log("====================");
  const summary = summarize(checks);
  for (const check of checks) {
    const icon = check.status === "ok" ? "✓" : check.status === "fail" ? "✗" : "?";
    console.log(`${icon} ${check.name}: ${check.detail}`);
    if (check.fix && check.status !== "ok") console.log(`  fix: ${check.fix}`);
  }
  console.log(`\nsummary: ${summary.total} checks, ${summary.failed} failed, ${summary.warningsOrUnknown} warnings or unknown`);
  return exitCode(checks);
}

function printJsonReport(checks) {
  console.log(JSON.stringify({ schemaVersion: 1, summary: summarize(checks), checks }, null, 2));
  return exitCode(checks);
}

const isMain =
  typeof process !== "undefined" &&
  process.argv?.[1] &&
  fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1]);
if (isMain) {
  const argv = process.argv.slice(2);
  const probe = !argv.includes("--no-probe");
  const json = argv.includes("--json");
  const jevOption = resolveJevOption({ argv, env: process.env, home: process.env.HOME || os.homedir() });
  const checks = await runDoctor({ probe, jevOption });
  process.exit(json ? printJsonReport(checks) : printReport(checks));
}
