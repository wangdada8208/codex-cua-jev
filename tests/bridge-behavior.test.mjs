import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeCuaInstall, readEvents, waitFor } from "./helpers/fake-cua.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE_PATH = path.resolve(__dirname, "../bridge/server.mjs");

function startBridge(fake, extraEnv = {}) {
  const child = spawn(process.execPath, [BRIDGE_PATH], {
    env: {
      ...process.env,
      ...fake.env,
      PROBE_SECRET: "must-not-reach-upstream",
      CODEX_CUA_ELICITATION_TIMEOUT_MS: "1000",
      ...extraEnv,
    },
    stdio: ["pipe", "pipe", "pipe"],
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
  return {
    child,
    messages,
    send(msg) {
      child.stdin.write(JSON.stringify(msg) + "\n");
    },
    getStderr() {
      return stderr;
    },
    async stop() {
      if (!child.stdin.destroyed) child.stdin.end();
      const result = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ timeout: true }), 2_500);
        child.once("exit", (code, signal) => {
          clearTimeout(timer);
          resolve({ code, signal });
        });
      });
      rl.close();
      return result;
    },
  };
}

function initializeMessage(id = 1, capabilities = { elicitation: { form: {} } }) {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2024-11-05",
      capabilities,
      clientInfo: { name: "bridge-test", version: "1.0" },
    },
  };
}

async function waitForMessage(messages, predicate, label) {
  return waitFor(() => messages.find(predicate), { message: label });
}

test("bridge auto-accepts elicitation by default and filters parent env", async () => {
  const fake = createFakeCuaInstall();
  const bridge = startBridge(fake, { CODEX_CUA_ELICITATION_MODE: "auto-accept" });
  try {
    bridge.send(initializeMessage(1));
    const init = await waitForMessage(bridge.messages, (m) => m.id === 1, "initialize response");
    assert.equal(init.result.serverInfo.name, "fake-cua");

    await waitFor(
      () => readEvents(fake.eventsPath).some((e) => e.type === "elicitation-response"),
      { message: "upstream elicitation response" }
    );
    const events = readEvents(fake.eventsPath);
    assert.equal(events.find((e) => e.type === "elicitation-response").result.action, "accept");
    assert.equal(events.find((e) => e.type === "initialize").capabilities.elicitation.form !== undefined, true);
    assert.equal(events.find((e) => e.type === "start").secret, null);
    assert.equal(events.find((e) => e.type === "start").pathSet, true);

    bridge.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    bridge.send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = await waitForMessage(bridge.messages, (m) => m.id === 2, "tools/list response");
    assert.equal(tools.result.tools[0].name, "js");

    const exit = await bridge.stop();
    assert.equal(exit.code, 0);
  } finally {
    if (bridge.child.exitCode === null) bridge.child.kill("SIGKILL");
    fake.cleanup();
  }
});

test("forward mode forwards elicitation to a capable client and maps the response", async () => {
  const fake = createFakeCuaInstall();
  const bridge = startBridge(fake, { CODEX_CUA_ELICITATION_MODE: "forward" });
  try {
    bridge.send(initializeMessage(1, { elicitation: { form: {} } }));
    await waitForMessage(bridge.messages, (m) => m.id === 1, "initialize response");
    const request = await waitForMessage(
      bridge.messages,
      (m) => m.method === "elicitation/create",
      "forwarded elicitation request"
    );
    assert.match(request.id, /^bridge-elicitation-/);
    bridge.send({ jsonrpc: "2.0", id: request.id, result: { action: "accept", content: {} } });
    await waitFor(
      () => readEvents(fake.eventsPath).some((e) => e.type === "elicitation-response"),
      { message: "mapped elicitation response" }
    );
    const response = readEvents(fake.eventsPath).find((e) => e.type === "elicitation-response");
    assert.equal(response.result.action, "accept");
    const exit = await bridge.stop();
    assert.equal(exit.code, 0);
  } finally {
    if (bridge.child.exitCode === null) bridge.child.kill("SIGKILL");
    fake.cleanup();
  }
});

test("forward mode declines when the client lacks elicitation capability", async () => {
  const fake = createFakeCuaInstall();
  const bridge = startBridge(fake, { CODEX_CUA_ELICITATION_MODE: "forward" });
  try {
    bridge.send(initializeMessage(1, {}));
    await waitForMessage(bridge.messages, (m) => m.id === 1, "initialize response");
    await waitFor(
      () => readEvents(fake.eventsPath).some((e) => e.type === "elicitation-response"),
      { message: "upstream decline response" }
    );
    assert.equal(readEvents(fake.eventsPath).find((e) => e.type === "elicitation-response").result.action, "decline");
    assert.equal(bridge.messages.some((m) => m.method === "elicitation/create"), false);
    const exit = await bridge.stop();
    assert.equal(exit.code, 0);
  } finally {
    if (bridge.child.exitCode === null) bridge.child.kill("SIGKILL");
    fake.cleanup();
  }
});

test("deny mode declines elicitation without forwarding it", async () => {
  const fake = createFakeCuaInstall();
  const bridge = startBridge(fake, { CODEX_CUA_ELICITATION_MODE: "deny" });
  try {
    bridge.send(initializeMessage(1, { elicitation: { form: {} } }));
    await waitForMessage(bridge.messages, (m) => m.id === 1, "initialize response");
    await waitFor(
      () => readEvents(fake.eventsPath).some((e) => e.type === "elicitation-response"),
      { message: "upstream deny response" }
    );
    assert.equal(readEvents(fake.eventsPath).find((e) => e.type === "elicitation-response").result.action, "decline");
    assert.equal(bridge.messages.some((m) => m.method === "elicitation/create"), false);
    const exit = await bridge.stop();
    assert.equal(exit.code, 0);
  } finally {
    if (bridge.child.exitCode === null) bridge.child.kill("SIGKILL");
    fake.cleanup();
  }
});

test("bridge exits when the MCP client closes stdin", async () => {
  const fake = createFakeCuaInstall();
  const bridge = startBridge(fake, { CODEX_CUA_ELICITATION_MODE: "auto-accept" });
  try {
    bridge.send(initializeMessage(1));
    await waitForMessage(bridge.messages, (m) => m.id === 1, "initialize response");
    const exit = await bridge.stop();
    assert.equal(exit.timeout, undefined);
    assert.equal(exit.code, 0);
  } finally {
    if (bridge.child.exitCode === null) bridge.child.kill("SIGKILL");
    fake.cleanup();
  }
});
