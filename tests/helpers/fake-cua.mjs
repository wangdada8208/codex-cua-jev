import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function createFakeCuaInstall(prefix = "codex-cua-fake-") {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const cuaNode = path.join(root, "cua_node");
  const binDir = path.join(cuaNode, "bin");
  const replDir = path.join(cuaNode, "lib/node_modules/@oai/cua-repl/bin");
  fs.mkdirSync(binDir, { recursive: true });
  fs.mkdirSync(replDir, { recursive: true });
  fs.symlinkSync(process.execPath, path.join(binDir, "node"));
  fs.writeFileSync(path.join(binDir, "node_repl"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });

  const repl = [
    'import fs from "node:fs";',
    'import path from "node:path";',
    'import readline from "node:readline";',
    'import { fileURLToPath } from "node:url";',
    'const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../");',
    'const eventsPath = path.join(root, "events.jsonl");',
    'function event(value) { fs.appendFileSync(eventsPath, JSON.stringify(value) + "\\n"); }',
    'function send(value) { process.stdout.write(JSON.stringify(value) + "\\n"); }',
    'event({ type: "start", secret: process.env.PROBE_SECRET ?? null, pathSet: Boolean(process.env.PATH) });',
    'const rl = readline.createInterface({ input: process.stdin });',
    'rl.on("line", (line) => {',
    '  let msg;',
    '  try { msg = JSON.parse(line); } catch { return; }',
    '  if (msg.method === "initialize") {',
    '    event({ type: "initialize", capabilities: msg.params?.capabilities ?? null });',
    '    send({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2024-11-05", serverInfo: { name: "fake-cua", version: "1.0" }, capabilities: { tools: {} } } });',
    '    setTimeout(() => send({ jsonrpc: "2.0", id: 99, method: "elicitation/create", params: { message: "delete file?" } }), 20);',
    '    return;',
    '  }',
    '  if (!msg.method && msg.id === 99) {',
    '    event({ type: "elicitation-response", result: msg.result ?? null, error: msg.error ?? null });',
    '    return;',
    '  }',
    '  if (msg.method === "tools/list") {',
    '    send({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "js", description: "fake js" }] } });',
    '    return;',
    '  }',
    '  if (msg.method === "tools/call") {',
    '    send({ jsonrpc: "2.0", id: msg.id, result: { isError: false, content: [{ type: "text", text: "success: true" }] } });',
    '    return;',
    '  }',
    '  if (msg.id !== undefined) send({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "unknown method" } });',
    '});',
    'process.on("SIGTERM", () => process.exit(0));',
    'process.on("SIGINT", () => process.exit(0));',
    '',
  ].join("\n");
  fs.writeFileSync(path.join(replDir, "cua-repl.mjs"), repl);

  const skyApp = path.join(root, "Codex Computer Use.app");
  const skyBinDir = path.join(skyApp, "Contents/SharedSupport/SkyComputerUseClient.app/Contents/MacOS");
  fs.mkdirSync(skyBinDir, { recursive: true });
  fs.writeFileSync(path.join(skyBinDir, "SkyComputerUseClient"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });

  return {
    root,
    cuaNode,
    skyApp,
    eventsPath: path.join(cuaNode, "events.jsonl"),
    env: {
      CODEX_CUA_NODE_DIR: cuaNode,
      CODEX_CUA_SKY_APP: skyApp,
    },
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

export function readEvents(eventsPath) {
  if (!fs.existsSync(eventsPath)) return [];
  return fs
    .readFileSync(eventsPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

export async function waitFor(predicate, { timeoutMs = 3_000, intervalMs = 25, message = "condition" } = {}) {
  const started = Date.now();
  for (;;) {
    const value = await predicate();
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw new Error(`Timed out waiting for ${message}`);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
