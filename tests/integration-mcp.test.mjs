import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeCuaInstall, waitFor } from "./helpers/fake-cua.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE_PATH = path.resolve(__dirname, "../bridge/server.mjs");

test("end-to-end bridge server handles MCP initialize, tools/list, and js call through a fake upstream", async () => {
  const fake = createFakeCuaInstall();
  const child = spawn(process.execPath, [BRIDGE_PATH], {
    env: { ...process.env, ...fake.env, CODEX_CUA_ELICITATION_MODE: "auto-accept" },
    stdio: ["pipe", "pipe", "pipe"],
  });
  const rl = readline.createInterface({ input: child.stdout });
  const messages = [];
  rl.on("line", (line) => {
    try {
      messages.push(JSON.parse(line));
    } catch {}
  });
  const send = (msg) => child.stdin.write(JSON.stringify(msg) + "\n");
  const waitForMessage = (id, label) =>
    waitFor(() => messages.find((m) => m.id === id), { message: label, timeoutMs: 4_000 });

  try {
    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: { elicitation: { form: {} } },
        clientInfo: { name: "integration-tester", version: "1.0.0" },
      },
    });
    const initResp = await waitForMessage(1, "MCP initialize response");
    assert.equal(initResp.result.serverInfo.name, "fake-cua");

    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const toolsResp = await waitForMessage(2, "MCP tools/list response");
    assert.ok(toolsResp.result.tools.some((tool) => tool.name === "js"));

    send({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "js", arguments: { code: "nodeRepl.write({ success: true })" } },
    });
    const callResp = await waitForMessage(3, "tools/call response");
    assert.equal(callResp.result.isError, false);
    assert.match(callResp.result.content.map((c) => c.text).join("\n"), /success:\s*true/);

    child.stdin.end();
    const exitStatus = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("bridge did not exit after stdin close")), 2_500);
      child.on("exit", (code, signal) => {
        clearTimeout(timer);
        resolve({ code, signal });
      });
    });
    assert.equal(exitStatus.code, 0);
  } finally {
    if (child.exitCode === null) child.kill("SIGKILL");
    rl.close();
    fake.cleanup();
  }
});
