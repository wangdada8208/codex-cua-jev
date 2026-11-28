import test from "node:test";
import assert from "node:assert/strict";
import { ask, buildDecisionRequest, INPUT_BUDGETS } from "../jev/decide.mjs";

const questions = { q: { type: "noul", instructions: "test" } };
const state = { goal: "test" };

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: `HTTP ${status}`,
    async json() {
      return body;
    },
  };
}

test("ask retries retryable network errors and then returns answers", async () => {
  let calls = 0;
  const result = await ask({
    state,
    questions,
    apiKey: "test-key",
    maxRetries: 2,
    timeoutMs: 100,
    totalTimeoutMs: 2_000,
    backoffMs: [1, 1, 1],
    fetchImpl: async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("fetch failed");
      return response(200, { answers: { q: { noul: 0.5 } }, usage: { input_tokens: 10 }, model: "test-model" });
    },
  });
  assert.equal(calls, 2);
  assert.equal(result.answers.q.noul, 0.5);
  assert.equal(result.costUsd, 10 * (0.042 / 1e6));
});

test("ask retries HTTP 429 and 5xx but not 4xx", async () => {
  let calls429 = 0;
  await ask({
    state,
    questions,
    apiKey: "test-key",
    maxRetries: 1,
    backoffMs: [1],
    fetchImpl: async () => {
      calls429 += 1;
      return calls429 === 1 ? response(429, { error: { message: "rate limited" } }) : response(200, { answers: { q: { noul: 1 } } });
    },
  });
  assert.equal(calls429, 2);

  let calls400 = 0;
  await assert.rejects(
    ask({
      state,
      questions,
      apiKey: "test-key",
      maxRetries: 2,
      backoffMs: [1],
      fetchImpl: async () => {
        calls400 += 1;
        return response(400, { error: { message: "bad request" } });
      },
    }),
    /HTTP 400/
  );
  assert.equal(calls400, 1);
});

test("ask stops after the configured network retry budget", async () => {
  let calls = 0;
  await assert.rejects(
    ask({
      state,
      questions,
      apiKey: "test-key",
      maxRetries: 1,
      backoffMs: [1],
      fetchImpl: async () => {
        calls += 1;
        throw new TypeError("fetch failed");
      },
    }),
    /Jev 网络调用失败/
  );
  assert.equal(calls, 2);
});

test("decision request stays inside the total input budget and keeps criteria consistent", () => {
  const candidates = Array.from({ length: 80 }, (_, i) => ({
    index: i + 1,
    role: "button",
    label: `candidate ${i} ${"x".repeat(200)}`,
    path: `toolbar ${"p".repeat(120)}`,
  }));
  const request = buildDecisionRequest({
    goal: `goal ${"g".repeat(2_000)}`,
    app: "Calculator",
    candidates,
    context: `context ${"c".repeat(4_000)}`,
    constraints: `constraints ${"k".repeat(4_000)}`,
    recentActions: Array.from({ length: 12 }, (_, i) => `action ${i} ${"a".repeat(200)}`),
  });
  assert.ok(JSON.stringify(request.state).length <= INPUT_BUDGETS.totalChars);
  for (const candidate of request.state.candidates) {
    assert.ok(Object.hasOwn(request.criteria, candidate.id), `${candidate.id} must remain selectable`);
  }
});

test("decision request includes short hierarchy clues in candidate descriptions", () => {
  const request = buildDecisionRequest({
    goal: "click OK",
    app: "Calculator",
    candidates: [{ index: 1, role: "button", label: "OK", path: "standard window > toolbar" }],
  });
  assert.equal(request.criteria.i1, "standard window > toolbar > button: OK");
});
