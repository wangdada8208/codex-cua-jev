import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  parseAX,
  selectCandidates,
  buildContext,
  runTask,
  validateActionResources,
} from "../jev/loop.mjs";
import {
  evaluatePolicy,
  matchSensitive,
} from "../jev/policy.mjs";
import {
  buildQuestions,
  normalizeDecision,
  sanitizeLabel,
} from "../jev/decide.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, "../fixtures/ax");

function readFixture(name) {
  return fs.readFileSync(path.join(FIXTURES_DIR, name), "utf8");
}

const CALENDAR_AX = readFixture("calendar-month.txt");
const SIMPLE_AX = [
  'Window: "Test", App: Calculator.',
  "0 standard window Test",
  "\t1 button OK",
].join("\n");

function makeDriver(axOrFactory = SIMPLE_AX) {
  const calls = { bind: 0, observe: 0, click: [], pressKey: [], typeText: [], setValue: [], drag: [], scroll: [] };
  let observeCount = 0;
  return {
    calls,
    async bind() {
      calls.bind += 1;
    },
    async observe() {
      calls.observe += 1;
      observeCount += 1;
      return typeof axOrFactory === "function" ? axOrFactory(observeCount) : axOrFactory;
    },
    async click(...args) {
      calls.click.push(args);
    },
    async drag(...args) {
      calls.drag.push(args);
    },
    async setValue(...args) {
      calls.setValue.push(args);
    },
    async typeText(...args) {
      calls.typeText.push(args);
    },
    async pressKey(...args) {
      calls.pressKey.push(args);
    },
    async scroll(...args) {
      calls.scroll.push(args);
    },
  };
}

function decision(overrides = {}) {
  return {
    action: "click_element",
    targetIndex: 1,
    targetKey: "i1",
    targetLabel: "button: OK",
    confidence: 1,
    risk: 0.01,
    done: 0.01,
    latencyMs: 1,
    ...overrides,
  };
}

async function mockRun(options) {
  const traceDir = fs.mkdtempSync(path.join(os.tmpdir(), "jev-test-"));
  try {
    return await runTask({ appName: "Calculator", goal: "click OK", emit: () => {}, traceDir, ...options });
  } finally {
    fs.rmSync(traceDir, { recursive: true, force: true });
  }
}

test("parseAX parses element indices, roles, and labels correctly", () => {
  const ax = readFixture("calculator.txt");
  const nodes = parseAX(ax);
  assert(nodes.length > 20, "Should extract more than 20 nodes");
  const seven = nodes.find((n) => n.index === 9);
  assert.equal(seven?.role, "button");
  assert.match(seven?.label, /7/);
});

test("parseAX matches longest role names and keeps ancestor path", () => {
  const nodes = parseAX(CALENDAR_AX);
  const menuBar = nodes.find((n) => n.index === 75);
  assert.equal(menuBar.role, "menu bar main-menu-bar");
  const addEvent = nodes.find((n) => n.index === 64);
  assert.match(addEvent.path, /toolbar$/);
});

test("selectCandidates preserves actionable buttons even in dense views", () => {
  const ax = readFixture("calculator.txt");
  const nodes = parseAX(ax);
  const candidates = selectCandidates(nodes, "", { max: 40 });
  assert(candidates.length <= 40);
  const labels = candidates.map((c) => c.label).join(" ");
  assert.match(labels, /All Clear/);
  assert.match(labels, /Add/);
});

test("selectCandidates with goal prioritizing relevant buttons", () => {
  const els = parseAX(CALENDAR_AX);
  const candidates = selectCandidates(els, "previous month", { max: 3 });
  assert.ok(candidates.map((c) => c.index).includes(56));
});

test("buildContext extracts compact state with key tokens", () => {
  const ctx = buildContext(CALENDAR_AX);
  assert.ok(ctx.includes("Calendar"));
  assert.ok(ctx.includes("September 2026"));
  assert.ok(ctx.split("\n").length <= 9);

  const calcAx = ['Window: "Calculator", App: Calculator.', '0 standard window Calculator', '\t4 text ‎42', '\t24 button Equals'].join("\n");
  const calcCtx = buildContext(calcAx);
  assert.ok(calcCtx.includes("42"));
});

test("policy gate handles done, risk, and sensitive labels", () => {
  const doneResult = evaluatePolicy({
    decision: { done: 0.95 },
    app: "Calculator",
  });
  assert.equal(doneResult.verdict, "done");

  const sensitiveResult = evaluatePolicy({
    decision: { targetLabel: "删除该文件", risk: 0.1 },
    app: "TextEdit",
  });
  assert.equal(sensitiveResult.verdict, "confirm");

  const unlistedApp = evaluatePolicy({
    decision: { action: "click_element", done: 0.1, risk: 0.05, confidence: 0.9, targetIndex: 1 },
    app: "UntrustedBrowserApp",
  });
  assert.equal(unlistedApp.verdict, "confirm");
});

test("policy confidence thresholds and lower-confidence apps", () => {
  const stop = evaluatePolicy({
    decision: { action: "click_element", done: 0.1, risk: 0.01, confidence: 0.2, targetIndex: 1 },
    app: "Calendar",
  });
  assert.equal(stop.verdict, "stop");

  const esc = evaluatePolicy({
    decision: { action: "click_element", done: 0.1, risk: 0.01, confidence: 0.35, targetIndex: 1 },
    app: "Calendar",
  });
  assert.equal(esc.verdict, "escalate");

  const calc = evaluatePolicy({
    decision: { action: "click_element", done: 0.1, risk: 0.03, confidence: 0.46, targetIndex: 24, targetLabel: "button: Equals" },
    app: "Calculator",
  });
  assert.equal(calc.verdict, "proceed");
});

test("policy models targetless actions separately", () => {
  const wait = evaluatePolicy({
    decision: { action: "wait", done: 0.1, risk: 0.01 },
    app: "Calculator",
  });
  assert.equal(wait.verdict, "proceed");

  const type = evaluatePolicy({
    decision: { action: "type_text", done: 0.1, risk: 0.01 },
    app: "Calculator",
  });
  assert.equal(type.verdict, "proceed");

  const clickWithoutTarget = evaluatePolicy({
    decision: { action: "click_element", done: 0.1, risk: 0.01, confidence: 0.9 },
    app: "Calculator",
  });
  assert.equal(clickWithoutTarget.verdict, "escalate");
  assert.equal(clickWithoutTarget.kind, "no_target");
});

test("browser apps use a stricter risk threshold", () => {
  const result = evaluatePolicy({
    decision: { action: "click_element", targetIndex: 1, confidence: 0.9, done: 0.1, risk: 0.15 },
    app: "Google Chrome",
  });
  assert.equal(result.verdict, "confirm");
});

test("matchSensitive detects payments, sends, and auth triggers", () => {
  assert.equal(matchSensitive("button 立即支付").id, "payment");
  assert.equal(matchSensitive("button Send message").id, "send");
  assert.equal(matchSensitive("button Search"), null);
});

test("sanitizeLabel removes noisy URLs, control characters, and normalizes whitespace", () => {
  const dirty = "Button https://malicious.example.com/api/test\u0000\u200b   Click Here   ";
  const clean = sanitizeLabel(dirty);
  assert.equal(clean, "Button Click Here");
});

test("buildQuestions marks element text as untrusted data", () => {
  const q = buildQuestions("Click OK", [{ index: 1, role: "button", label: "OK" }]);
  assert.match(q.questions.target.instructions, /untrusted UI text/);
  assert.equal(q.criteria.i1, "button: OK");
});

test("buildQuestions and normalizeDecision stay consistent", () => {
  const candidates = [
    { index: 1, role: "button", label: "OK" },
    { index: 2, role: "button", label: "Cancel" },
  ];
  const q = buildQuestions("Click OK", candidates);
  assert.equal(q.criteria.i1, "button: OK");
  assert.equal(q.criteria.i2, "button: Cancel");

  const norm = normalizeDecision(
    {
      target: { choice: "i1", confidence: 0.95 },
      action: { choice: "click_element" },
      done: { noul: 0.1 },
      risk: { noul: 0.05 },
    },
    q.criteria
  );
  assert.equal(norm.targetKey, "i1");
  assert.equal(norm.targetIndex, 1);
  assert.equal(norm.confidence, 0.95);
});

test("dry run plans one action without side effects and uses explicit step counts", async () => {
  const driver = makeDriver(CALENDAR_AX);
  const decide = async () => decision({ targetIndex: 56, targetKey: "i56", targetLabel: "button: previous month" });
  const res = await mockRun({ driver, decide, dryRun: true, maxSteps: 1 });
  assert.equal(res.status, "dry_run");
  assert.equal(driver.calls.click.length, 0, "dryRun must not click");
  assert.equal(res.stepsPlanned, 1);
  assert.equal(res.stepsExecuted, 0);
  assert.equal(res.planned.action, "click_element");
});

test("resources callback is called once per step and before Jev selection", async () => {
  const driver = makeDriver(SIMPLE_AX);
  const calls = [];
  const resources = async (step, currentDecision) => {
    calls.push([step, currentDecision]);
    return {};
  };
  const res = await mockRun({ driver, resources, decide: async () => decision(), dryRun: true, maxSteps: 1 });
  assert.equal(res.status, "dry_run");
  assert.deepEqual(calls, [[1, null]]);
});

test("task completes when state verify function succeeds", async () => {
  const driver = makeDriver((count) =>
    count >= 2 ? CALENDAR_AX.replace("September 2026", "October 2026") : CALENDAR_AX
  );
  const decide = async () => decision({ targetIndex: 58, targetKey: "i58", targetLabel: "button: next month" });

  const res = await mockRun({
    driver,
    decide,
    dryRun: false,
    maxSteps: 3,
    goal: "switch to October 2026",
    verify: (ax) => ax.includes("October 2026"),
  });
  assert.equal(res.status, "done");
  assert.equal(res.verified, true);
  assert.equal(res.stepsExecuted, 1);
});

test("single actionable candidate can still be evaluated", async () => {
  const driver = makeDriver(SIMPLE_AX);
  const res = await mockRun({ driver, decide: async () => decision(), dryRun: true, maxSteps: 1 });
  assert.equal(res.status, "dry_run");
});

test("Jev completion without verify returns done_unverified", async () => {
  const driver = makeDriver(SIMPLE_AX);
  const res = await mockRun({
    driver,
    decide: async () => decision({ done: 0.95 }),
    dryRun: false,
    maxSteps: 1,
  });
  assert.equal(res.status, "done_unverified");
  assert.equal(res.verified, false);
});

test("missing key or coordinates stop before execution", async () => {
  assert.equal(validateActionResources({ action: "press_key" }, {}).includes("resources.key"), true);
  assert.equal(validateActionResources({ action: "click_at" }, {}).includes("resources.at"), true);
  assert.equal(validateActionResources({ action: "drag" }, { from: [1, 2] }).includes("resources.from"), true);

  const driver = makeDriver(SIMPLE_AX);
  const res = await mockRun({
    driver,
    decide: async () => decision({ action: "press_key", targetIndex: null, targetKey: null, confidence: null }),
    dryRun: false,
    maxSteps: 1,
  });
  assert.equal(res.status, "escalate");
  assert.equal(res.kind, "invalid_action_resources");
  assert.equal(driver.calls.pressKey.length, 0);
});

test("repeated no-change actions escalate instead of spending the whole step budget", async () => {
  const driver = makeDriver(SIMPLE_AX);
  const res = await mockRun({ driver, decide: async () => decision(), dryRun: false, maxSteps: 5 });
  assert.equal(res.status, "escalate");
  assert.equal(res.kind, "repeated_no_change");
  assert.equal(res.stepsExecuted, 2);
  assert.equal(driver.calls.click.length, 2);
});

test("invalid traceId is rejected before a trace file can escape the trace directory", async () => {
  const driver = makeDriver(SIMPLE_AX);
  await assert.rejects(
    mockRun({ driver, decide: async () => decision(), traceId: "../escape" }),
    /traceId may contain only/
  );
});

test("trace redacts goal and target text by default", async () => {
  const traceDir = fs.mkdtempSync(path.join(os.tmpdir(), "jev-trace-"));
  try {
    const driver = makeDriver(SIMPLE_AX);
    const res = await runTask({
      driver,
      appName: "Calculator",
      goal: "type my private password",
      emit: () => {},
      traceDir,
      traceId: "redaction-test",
      decide: async () => decision(),
      dryRun: true,
    });
    assert.equal(res.status, "dry_run");
    const trace = fs.readFileSync(path.join(traceDir, "redaction-test.jsonl"), "utf8");
    assert.equal(trace.includes("private password"), false);
    assert.equal(trace.includes("button: OK"), false);
    assert.match(trace, /\[redacted:/);
  } finally {
    fs.rmSync(traceDir, { recursive: true, force: true });
  }
});
