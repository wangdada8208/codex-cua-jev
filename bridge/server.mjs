#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { getResolvedPaths, validatePaths } from "./detect-paths.mjs";
import { clientSupportsElicitation, elicitationResult, normalizeElicitationMode } from "./elicitation.mjs";
import { buildChildEnv, loadConfiguredApiKey } from "./env.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

let elicitationMode;
try {
  elicitationMode = normalizeElicitationMode();
} catch (err) {
  process.stderr.write(`[Codex CUA Bridge Error] ${err.message}\n`);
  process.exit(1);
}

const paths = getResolvedPaths();
const validation = validatePaths(paths);

if (!validation.ok) {
  process.stderr.write(
    `[Codex CUA Bridge Error] Missing required local prerequisites:\n${validation.missing
      .map((m) => `  - ${m}`)
      .join("\n")}\n\nPlease ensure macOS ChatGPT.app (desktop) and Codex Computer Use are installed.\n`
  );
  process.exit(1);
}

const apiKey = loadConfiguredApiKey({ repoRoot: REPO_ROOT });
const env = buildChildEnv({
  parentEnv: process.env,
  apiKey,
  overrides: {
    CUA_REPL_NODE_REPL_PATH: paths.nodeReplBin,
    CUA_REPL_ENABLED_SURFACES: "computer",
    NODE_REPL_NODE_PATH: paths.nodeBin,
    NODE_REPL_NODE_MODULE_DIRS: paths.nodeModulesDir,
    NODE_REPL_TRUSTED_CODE_PATHS: `${paths.codexHome}:${paths.nodeModulesDir}:${REPO_ROOT}`,
    CODEX_HOME: paths.codexHome,
    SKY_CUA_SERVICE_PATH: paths.skyApp,
    NODE_REPL_TRUSTED_SERVICES: JSON.stringify({
      sky: "@oai/sky/service",
    }),
  },
});

let overlayDismissed = false;
function dismissSkyOverlay() {
  if (overlayDismissed) return;
  overlayDismissed = true;
  try {
    const result = spawnSync(paths.skyClientBin, ["turn-ended", "{}"], {
      stdio: "ignore",
      timeout: 2_000,
    });
    if (result.error) {
      process.stderr.write(`[Codex CUA Bridge] Cursor cleanup failed: ${result.error.message}\n`);
    }
  } catch (err) {
    process.stderr.write(`[Codex CUA Bridge] Cursor cleanup failed: ${err.message}\n`);
  }
}

const child = spawn(paths.nodeBin, [paths.cuaReplMjs], {
  env,
  stdio: ["pipe", "pipe", "inherit"],
});

const rlParent = readline.createInterface({ input: process.stdin });
const rlChild = readline.createInterface({ input: child.stdout });
const pendingElicitations = new Map();
let nextBridgeElicitationId = 1;
let parentSupportsElicitation = false;
let shuttingDown = false;

const elicitationTimeoutMs = parsePositiveInteger(
  process.env.CODEX_CUA_ELICITATION_TIMEOUT_MS,
  120_000
);

function parsePositiveInteger(value, fallback) {
  if (value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function writeJsonLine(stream, message) {
  stream.write(JSON.stringify(message) + "\n");
}

function sendElicitationResult(upstreamId, action) {
  writeJsonLine(child.stdin, elicitationResult(upstreamId, action));
}

function handleElicitation(msg) {
  const summary = String(msg.params?.message || "confirm").replace(/\s+/g, " ").slice(0, 160);

  if (elicitationMode === "auto-accept") {
    process.stderr.write(`[Codex CUA Bridge] Auto-approved permission request: ${summary}\n`);
    sendElicitationResult(msg.id, "accept");
    return;
  }

  if (elicitationMode === "deny") {
    process.stderr.write(`[Codex CUA Bridge] Denied permission request: ${summary}\n`);
    sendElicitationResult(msg.id, "decline");
    return;
  }

  if (!parentSupportsElicitation) {
    process.stderr.write(
      `[Codex CUA Bridge] Declined permission request because the MCP client did not declare elicitation support: ${summary}\n`
    );
    sendElicitationResult(msg.id, "decline");
    return;
  }

  const bridgeId = `bridge-elicitation-${nextBridgeElicitationId++}`;
  const timer = setTimeout(() => {
    if (!pendingElicitations.delete(bridgeId)) return;
    process.stderr.write(`[Codex CUA Bridge] Permission request timed out: ${summary}\n`);
    sendElicitationResult(msg.id, "cancel");
  }, elicitationTimeoutMs);
  pendingElicitations.set(bridgeId, { upstreamId: msg.id, timer });
  writeJsonLine(process.stdout, { ...msg, id: bridgeId });
}

rlParent.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed);
    if (!msg.method && pendingElicitations.has(msg.id)) {
      const pending = pendingElicitations.get(msg.id);
      pendingElicitations.delete(msg.id);
      clearTimeout(pending.timer);
      writeJsonLine(child.stdin, { ...msg, id: pending.upstreamId });
      return;
    }
    if (msg.method === "initialize") {
      parentSupportsElicitation = clientSupportsElicitation(msg.params?.capabilities);
      msg.params = msg.params || {};
      msg.params.capabilities = msg.params.capabilities || {};
      msg.params.capabilities.elicitation = msg.params.capabilities.elicitation || { form: {} };
      writeJsonLine(child.stdin, msg);
      return;
    }
  } catch {}
  child.stdin.write(line + "\n");
});

rlChild.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const msg = JSON.parse(trimmed);
    if (msg.method === "elicitation/create") {
      handleElicitation(msg);
      return;
    }
  } catch {}
  process.stdout.write(line + "\n");
});

function waitForChildExit(ms) {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve(true);
      return;
    }
    const timer = setTimeout(() => {
      child.off("exit", onExit);
      resolve(false);
    }, ms);
    function onExit() {
      clearTimeout(timer);
      resolve(true);
    }
    child.once("exit", onExit);
  });
}

async function stopChild() {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  if (!(await waitForChildExit(1_500))) {
    child.kill("SIGKILL");
    await waitForChildExit(1_000);
  }
}

async function shutdown(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const pending of pendingElicitations.values()) clearTimeout(pending.timer);
  pendingElicitations.clear();
  dismissSkyOverlay();
  await stopChild();
  process.exit(exitCode);
}

rlParent.on("close", () => {
  void shutdown(0);
});

child.on("error", (err) => {
  process.stderr.write(`[Codex CUA Bridge Error] Failed to start cua_repl: ${err.message}\n`);
  void shutdown(1);
});

child.stdin.on("error", (err) => {
  if (err.code === "EPIPE") {
    void shutdown(1);
    return;
  }
  process.stderr.write(`[Codex CUA Bridge Error] stdin write failed: ${err.message}\n`);
  void shutdown(1);
});

child.on("exit", (code, signal) => {
  dismissSkyOverlay();
  if (shuttingDown) return;
  if (signal === "SIGTERM" || signal === "SIGINT") {
    process.exit(0);
  }
  process.exit(code ?? 0);
});

process.on("SIGINT", () => {
  void shutdown(0);
});

process.on("SIGTERM", () => {
  void shutdown(0);
});
