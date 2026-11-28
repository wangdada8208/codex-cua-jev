/**
 * jev-use 循环引擎：观测（Computer Use）→ 决策（Jev）→ 门槛（Policy）→ 执行（Computer Use）。
 *
 * 设计约束：必须在 Codex 桌面 App 的 cua_repl JS 运行时里执行（那里有全局 `cua`）。
 * 本模块本身不 import 任何 cua 专有 API，通过 driver 适配器注入，便于单测。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decide as jevDecide } from "./decide.mjs";
import { evaluatePolicy, DEFAULT_ALLOWED_APPS } from "./policy.mjs";

const PROJECT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/* --------------------------- AX 解析与候选 --------------------------- */

const ROLES = [
  "standard window",
  "split group",
  "scroll area",
  "HTML content",
  "content list",
  "menu bar main-menu-bar",
  "menu bar",
  "toolbar",
  "radio button",
  "close button",
  "minimize button",
  "full screen button",
  "zoom button",
  "search field",
  "text field",
  "pop up button",
  "toggle button",
  "stepper",
  "combo box",
  "menu item",
  "button",
  "checkbox",
  "heading",
  "image",
  "link",
  "text",
  "grid",
  "list",
  "date time area",
  "row",
  "tab",
  "container",
  "Event",
].sort((a, b) => b.length - a.length);

const CLICKABLE_ROLES = new Set([
  "button",
  "radio button",
  "close button",
  "minimize button",
  "full screen button",
  "zoom button",
  "link",
  "menu item",
  "text field",
  "search field",
  "checkbox",
  "pop up button",
  "toggle button",
  "stepper",
  "combo box",
  "tab",
  "list",
  "date time area",
  "Event",
]);

function cleanAxInline(text) {
  return String(text ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b\u200e\u200f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** 把 AX 文本解析成元素列表：{index, role, label, depth, raw, path} */
export function parseAX(axText) {
  const out = [];
  const stack = [];
  for (const line of String(axText ?? "").split("\n")) {
    const m = line.match(/^(\s*)(\d+)\s+(.*)$/);
    if (!m) continue;
    const depth = m[1].replace(/\t/g, "    ").length;
    const rest = m[3].trim();
    const role = ROLES.find((r) => rest === r || rest.startsWith(r + " ")) ?? rest.split(" ")[0];
    const label = cleanAxInline(
      rest
        .slice(role.length)
        .trim()
        .replace(/,?\s*Secondary Actions:.*$/i, "")
    );

    while (stack.length && stack[stack.length - 1].depth >= depth) stack.pop();
    const parent = stack[stack.length - 1];
    const ancestors = parent ? [...parent.ancestors, parent.role].slice(-2) : [];
    const node = {
      index: Number(m[2]),
      role,
      label,
      depth,
      raw: line,
      ancestors,
      path: ancestors.join(" > "),
    };
    out.push(node);
    stack.push(node);
  }
  return out;
}

/**
 * 候选筛选：角色过滤 + 轻量打分。
 * 关键教训（P0 实测）：绝不能按位置盲截断，否则目标会被列表项挤出候选集。
 */
export function selectCandidates(elements, goal = "", { max = 40 } = {}) {
  const tokens = String(goal)
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fff]+/)
    .filter((t) => t.length >= 2);

  const scored = [];
  for (const el of elements) {
    if (!CLICKABLE_ROLES.has(el.role)) continue;
    let score = 0;
    if (["button", "toggle button", "radio button", "menu item", "pop up button", "combo box"].includes(el.role)) score += 3;
    if (["text field", "search field"].includes(el.role)) score += 2;
    if (el.role === "link") score += 1;
    const label = `${el.label}`.toLowerCase();
    if (label) {
      for (const t of tokens) if (label.includes(t)) score += 4;
    } else {
      score -= 2;
    }
    if (/^javascript:;?$/.test(el.label.trim()) || !el.label.trim()) score -= 2;
    if (/previous month|next month|today|搜索|search/i.test(el.label) && /month|搜索|search/i.test(goal)) score += 6;
    if (el.role === "toggle button" && /toolbar|tool\b|tool\s/i.test(goal)) score += 5;
    scored.push({ ...el, score });
  }

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  const clipped = scored.length > max;
  const selected = scored.slice(0, max);
  return Object.assign(selected, { clipped, totalClickable: scored.length });
}

/**
 * 给 Jev 的少量上下文：窗口标题 + 关键文本行（如计算器显示值）+ 焦点行。
 * 这些"状态反馈"是 Jev 能连续做对多步操作的关键，避免只给候选、看不到当前值。
 */
export function buildContext(axText, { maxTextLines = 6 } = {}) {
  const lines = String(axText ?? "")
    .split("\n")
    .map((l) => cleanAxInline(l))
    .filter(Boolean);
  const head = lines.slice(0, 2);
  const texts = lines.filter((l) => /^\d+\s+text\b/.test(l)).slice(0, maxTextLines);
  const focus = lines.find((l) => /focused UI element/i.test(l));
  return [...head, ...texts, focus].filter(Boolean).join("\n").slice(0, 1_500);
}

/* ------------------------------ cua 适配 ------------------------------ */

export function createCuaDriver(cua) {
  let app = null;
  return {
    async bind(appName) {
      app = await cua.getApp(appName);
      return app;
    },
    async observe({ full = true } = {}) {
      return withRetry(() => app.getAXState({ emit: false, disableDiffing: full }), { attempts: 3, delayMs: 300 });
    },
    async click(index, options) {
      return app.click(index, options);
    },
    async drag(from, to) {
      return app.drag(from, to);
    },
    async setValue(index, value) {
      return app.setValue(index, value);
    },
    async typeText(text) {
      return app.typeText(text);
    },
    async pressKey(key) {
      return app.pressKey(key);
    },
    async scroll(index, direction, pages) {
      return app.scroll(index, direction, pages);
    },
  };
}

/* ------------------------------- 动作边界 ------------------------------- */

function isPoint(value) {
  return Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n));
}

export function validateActionResources(decision, resources = {}) {
  switch (decision?.action) {
    case "click_element":
      if (!Number.isInteger(decision.targetIndex)) return "click_element 需要有效的 targetIndex";
      return null;
    case "click_at":
      if (!isPoint(resources.at)) return "click_at 需要 resources.at = [x, y]";
      return null;
    case "drag":
      if (!isPoint(resources.from) || !isPoint(resources.to)) return "drag 需要 resources.from 和 resources.to 坐标";
      return null;
    case "set_value":
      if (!Number.isInteger(decision.targetIndex)) return "set_value 需要有效的 targetIndex";
      if (typeof resources.text !== "string") return "set_value 需要字符串 resources.text";
      return null;
    case "type_text":
      if (typeof resources.text !== "string" || resources.text.length === 0) return "type_text 需要非空字符串 resources.text";
      return null;
    case "press_key":
      if (typeof resources.key !== "string" || resources.key.length === 0) return "press_key 需要非空字符串 resources.key";
      return null;
    case "scroll":
      if (!Number.isInteger(decision.targetIndex)) return "scroll 需要有效的 targetIndex";
      return null;
    case "wait":
      return null;
    default:
      return `不支持的动作类型：${decision?.action}`;
  }
}

export async function executeAction(driver, decision, resources = {}) {
  const invalid = validateActionResources(decision, resources);
  if (invalid) throw new Error(invalid);

  switch (decision.action) {
    case "click_element":
      return driver.click(decision.targetIndex, resources.mouseButton ? { mouseButton: resources.mouseButton } : undefined);
    case "click_at":
      return driver.click(resources.at);
    case "drag":
      return driver.drag(resources.from, resources.to);
    case "set_value":
      return driver.setValue(decision.targetIndex, resources.text);
    case "type_text":
      return driver.typeText(resources.text);
    case "press_key":
      return driver.pressKey(resources.key);
    case "scroll":
      return driver.scroll(decision.targetIndex, String(resources.direction ?? "down"), 1);
    case "wait": {
      const ms = Number.isFinite(resources.ms) ? Math.min(Math.max(resources.ms, 0), 10_000) : 500;
      return sleep(ms);
    }
    default:
      throw new Error(`不支持的动作类型：${decision.action}`);
  }
}

/* ------------------------------- 主循环 ------------------------------- */

const defaultEmit = (line) =>
  globalThis.nodeRepl?.write ? globalThis.nodeRepl.write(line + "\n") : console.log(line);

const TRACE_ID_RE = /^[A-Za-z0-9._-]+$/;

function traceText(value, includeContent) {
  const text = String(value ?? "");
  return includeContent ? text : `[redacted:${text.length} chars]`;
}

function decisionForTrace(decision, includeContent) {
  if (!decision) return decision;
  const { raw, targetLabel, ...rest } = decision;
  return {
    ...rest,
    targetLabel: targetLabel == null ? targetLabel : traceText(targetLabel, includeContent),
  };
}

function plannedForTrace(planned, includeContent) {
  if (!planned || typeof planned !== "object") return planned;
  if (includeContent) return planned;
  const summary = {};
  for (const [key, value] of Object.entries(planned)) {
    if (typeof value === "string") summary[key] = traceText(value, false);
    else if (Array.isArray(value)) summary[key] = `[redacted array:${value.length}]`;
    else if (value && typeof value === "object") summary[key] = "[redacted object]";
    else summary[key] = value;
  }
  return summary;
}

function resolveTracePath(traceDir, traceId, appName) {
  if (traceId !== undefined && !TRACE_ID_RE.test(traceId)) {
    throw new Error("traceId may contain only letters, numbers, dot, underscore, and hyphen");
  }
  const runId = traceId ?? `${new Date().toISOString().replace(/[:.]/g, "-")}-${String(appName).replace(/\W+/g, "")}`;
  const resolvedDir = path.resolve(traceDir);
  const tracePath = path.resolve(resolvedDir, `${runId}.jsonl`);
  const relative = path.relative(resolvedDir, tracePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("resolved trace path escapes traceDir");
  }
  return { runId, traceDir: resolvedDir, tracePath };
}

export function pruneTraces(traceDir, { keep = 50 } = {}) {
  if (!Number.isInteger(keep) || keep < 1) return;
  if (!fs.existsSync(traceDir)) return;
  const files = fs
    .readdirSync(traceDir)
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => {
      const filePath = path.join(traceDir, name);
      return { filePath, mtimeMs: fs.statSync(filePath).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  for (const file of files.slice(keep)) fs.rmSync(file.filePath, { force: true });
}

export async function runTask({
  driver,
  appName,
  goal,
  dryRun = true,
  maxSteps = 30,
  candidateMax = 40,
  allowedApps = DEFAULT_ALLOWED_APPS,
  thresholds,
  decide = jevDecide,
  emit = defaultEmit,
  traceDir = path.join(PROJECT_DIR, "runs"),
  traceId,
  resources = {},
  constraints = "",
  plan = "",
  jevOptions = {},
  verify,
  maxDurationMs = 300_000,
  observeTimeoutMs = 15_000,
  actionTimeoutMs = 15_000,
  maxNoChangeRepeats = 2,
  traceIncludeContent = false,
  traceKeep = 50,
}) {
  const traceInfo = resolveTracePath(traceDir, traceId, appName);
  const { runId, tracePath } = traceInfo;
  fs.mkdirSync(traceInfo.traceDir, { recursive: true });
  pruneTraces(traceInfo.traceDir, { keep: traceKeep });
  const record = (entry) =>
    fs.appendFileSync(tracePath, JSON.stringify({ ts: new Date().toISOString(), runId, ...entry }) + "\n");

  emit(`[jev-use] run=${runId} app=${appName} dryRun=${dryRun} goal=${goal}`);
  record({
    event: "start",
    appName,
    goal: traceText(goal, traceIncludeContent),
    dryRun,
    maxSteps,
    maxDurationMs,
    plan: traceText(plan, traceIncludeContent),
  });

  const startedAt = Date.now();
  const observe = async (options) =>
    withTimeout(driver.observe(options), observeTimeoutMs, "observe accessibility state");
  const checkVerify = async (value) => {
    if (!verify) return { done: false };
    try {
      return { done: Boolean(await withTimeout(verify(value), observeTimeoutMs, "verify task completion")) };
    } catch (err) {
      return { error: err };
    }
  };
  const verifyFailure = (step, err) =>
    finish("error", {
      stepsExecuted: step,
      tracePath,
      message: `verify 失败：${err.message}`,
      elapsedMs: Date.now() - startedAt,
    });

  let observation;
  try {
    await withTimeout(driver.bind(appName), actionTimeoutMs, "bind application");
    observation = await observe({ full: true });
  } catch (err) {
    return finish("error", {
      stepsExecuted: 0,
      tracePath,
      message: `初始化或首次观察失败：${err.message}`,
      elapsedMs: Date.now() - startedAt,
    });
  }
  const recentActions = [];
  let lastActionSignature = null;
  let noChangeRepeatCount = 0;

  for (let step = 1; step <= maxSteps; step++) {
    if (Date.now() - startedAt > maxDurationMs) {
      return finish("stop", {
        kind: "time_budget",
        stepsExecuted: step - 1,
        tracePath,
        message: `超过总耗时上限 ${maxDurationMs}ms`,
        elapsedMs: Date.now() - startedAt,
      });
    }

    const initialVerification = await checkVerify(observation);
    if (initialVerification.error) return verifyFailure(step - 1, initialVerification.error);
    if (initialVerification.done) {
      return finish("done", {
        stepsExecuted: step - 1,
        tracePath,
        verified: true,
        elapsedMs: Date.now() - startedAt,
      });
    }

    let stepResources;
    try {
      stepResources = typeof resources === "function" ? ((await resources(step, null)) ?? {}) : resources;
    } catch (err) {
      return finish("error", {
        stepsExecuted: step - 1,
        tracePath,
        message: `Planner resources 失败：${err.message}`,
        elapsedMs: Date.now() - startedAt,
      });
    }
    if (stepResources.skipJev) {
      return finish(dryRun ? "dry_run" : "escalate", {
        stepsPlanned: dryRun ? 1 : step,
        stepsExecuted: step - 1,
        tracePath,
        planned: stepResources,
        message: "Planner 直接动作不在 Jev 决策循环内执行；请使用 Workflow B 并显式检查策略",
        elapsedMs: Date.now() - startedAt,
      });
    }

    const stepGoal = stepResources.jevGoal ?? goal;

    let candidates = selectCandidates(parseAX(observation), stepGoal, { max: candidateMax });
    if (candidates.length === 0) {
      observation = await observe({ full: true });
      candidates = selectCandidates(parseAX(observation), stepGoal, { max: candidateMax });
      if (candidates.length === 0) {
        record({ event: "no_candidates", step });
        return finish("escalate", {
          stepsExecuted: step - 1,
          tracePath,
          message: "没有可操作的候选元素；应用可能没有暴露足够的 Accessibility 信息",
          elapsedMs: Date.now() - startedAt,
        });
      }
    }
    if (candidates.clipped) {
      emit(`[step ${step}] 候选截断：${candidates.totalClickable} → ${candidateMax}（已按角色/相关度排序）`);
    }

    let decision;
    try {
      decision = await decide({
        goal: stepGoal,
        app: appName,
        candidates,
        context: buildContext(observation),
        recentActions,
        constraints: [stepResources.jevPlan ?? "", plan ? `Plan (from planner): ${plan}` : "", constraints]
          .filter(Boolean)
          .join("\n"),
        ...jevOptions,
      });
    } catch (err) {
      record({ event: "decide_error", step, message: err.message });
      return finish("error", {
        stepsExecuted: step - 1,
        tracePath,
        message: err.message,
        elapsedMs: Date.now() - startedAt,
      });
    }

    const invalidTarget = decision.targetIndex != null && !candidates.some((c) => c.index === decision.targetIndex);
    if (invalidTarget) {
      return finish("escalate", {
        stepsExecuted: step - 1,
        tracePath,
        decision,
        message: "目标不在当前候选集中",
        elapsedMs: Date.now() - startedAt,
      });
    }

    const gate = evaluatePolicy({ decision, app: appName, allowedApps, step, maxSteps, thresholds, dryRun });
    const target = decision.targetIndex != null ? `i${decision.targetIndex} (${decision.targetLabel ?? "?"})` : "—";
    const line =
      `[step ${step}] Jev ${decision.latencyMs}ms · ${decision.action ?? "?"} ${target} · ` +
      `conf=${fmt(decision.confidence)} risk=${fmt(decision.risk)} done=${fmt(decision.done)} → ${gate.verdict}` +
      (gate.reasons.length ? ` · ${gate.reasons.join("；")}` : "");
    emit(line);
    record({
      event: "step",
      step,
      candidates: candidates.length,
      decision: decisionForTrace(decision, traceIncludeContent),
      gate,
    });

    if (gate.verdict === "done") {
      if (verify) {
        const completionVerification = await checkVerify(observation);
        if (completionVerification.error) return verifyFailure(step - 1, completionVerification.error);
        if (completionVerification.done) {
          return finish("done", {
            stepsExecuted: step - 1,
            tracePath,
            decision,
            gate,
            verified: true,
            elapsedMs: Date.now() - startedAt,
          });
        }
        record({ event: "verify_mismatch", step });
        return finish("escalate", {
          stepsExecuted: step - 1,
          tracePath,
          decision,
          gate,
          message: "Jev 判断完成，但独立 verify 未确认目标状态",
          elapsedMs: Date.now() - startedAt,
        });
      }
      return finish("done_unverified", {
        stepsExecuted: step - 1,
        tracePath,
        decision,
        gate,
        verified: false,
        message: "Jev 判断完成，但调用方未提供独立 verify",
        elapsedMs: Date.now() - startedAt,
      });
    }

    if (gate.verdict !== "proceed") {
      return finish(gate.verdict, {
        stepsExecuted: step - 1,
        tracePath,
        decision,
        gate,
        elapsedMs: Date.now() - startedAt,
      });
    }

    const invalidResources = validateActionResources(decision, stepResources);
    if (invalidResources) {
      return finish("escalate", {
        kind: "invalid_action_resources",
        stepsExecuted: step - 1,
        tracePath,
        decision,
        gate,
        message: invalidResources,
        elapsedMs: Date.now() - startedAt,
      });
    }

    if (dryRun) {
      return finish("dry_run", {
        stepsPlanned: 1,
        stepsExecuted: 0,
        tracePath,
        planned: {
          action: decision.action,
          targetIndex: decision.targetIndex,
          targetLabel: decision.targetLabel,
        },
        gate,
        elapsedMs: Date.now() - startedAt,
      });
    }

    const tAct = Date.now();
    try {
      await withTimeout(executeAction(driver, decision, stepResources), actionTimeoutMs, `action ${decision.action}`);
    } catch (err) {
      record({ event: "action_error", step, message: err.message });
      return finish("error", {
        stepsExecuted: step,
        tracePath,
        message: `动作执行失败：${err.message}`,
        elapsedMs: Date.now() - startedAt,
      });
    }
    const actMs = Date.now() - tAct;

    const previousObservation = observation;
    try {
      observation = await observe({ full: true });
    } catch (err) {
      record({ event: "observe_error", step, message: err.message });
      return finish("error", {
        stepsExecuted: step,
        tracePath,
        message: `动作后观察失败：${err.message}`,
        elapsedMs: Date.now() - startedAt,
      });
    }

    const noChange = observation === previousObservation;
    const signature = JSON.stringify([
      decision.action,
      decision.targetIndex,
      stepResources.at,
      stepResources.from,
      stepResources.to,
      stepResources.text,
      stepResources.key,
      stepResources.direction,
    ]);
    if (noChange && signature === lastActionSignature) noChangeRepeatCount += 1;
    else noChangeRepeatCount = noChange ? 1 : 0;
    lastActionSignature = signature;

    recentActions.push(`${decision.action} i${decision.targetIndex} → ${noChange ? "no change" : "changed"}`);
    emit(`         └ 动作 ${actMs}ms · ${noChange ? "界面无变化" : "界面已变化"}`);
    record({ event: "action", step, actMs, noChange, action: decision.action, targetIndex: decision.targetIndex });

    if (noChangeRepeatCount >= maxNoChangeRepeats) {
      return finish("escalate", {
        kind: "repeated_no_change",
        stepsExecuted: step,
        tracePath,
        message: "同一动作连续执行后界面仍无变化",
        elapsedMs: Date.now() - startedAt,
      });
    }
  }

  const finalVerification = await checkVerify(observation);
  if (finalVerification.error) return verifyFailure(maxSteps, finalVerification.error);
  if (finalVerification.done) {
    return finish("done", {
      stepsExecuted: maxSteps,
      tracePath,
      verified: true,
      elapsedMs: Date.now() - startedAt,
    });
  }
  return finish("max_steps", {
    stepsExecuted: maxSteps,
    tracePath,
    elapsedMs: Date.now() - startedAt,
  });

  function finish(status, extra) {
    const elapsedMs = extra.elapsedMs ?? Date.now() - startedAt;
    const recorded = { ...extra, elapsedMs };
    if (recorded.decision) recorded.decision = decisionForTrace(recorded.decision, traceIncludeContent);
    if (recorded.planned) recorded.planned = plannedForTrace(recorded.planned, traceIncludeContent);
    record({ event: "finish", status, ...recorded });
    emit(`[jev-use] 结束：${status} · 用时 ${(elapsedMs / 1000).toFixed(1)}s · trace=${tracePath}`);
    return { status, ...extra, elapsedMs };
  }

}

const fmt = (n) => (typeof n === "number" ? n.toFixed(2) : "n/a");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function withTimeout(promise, ms, label = "operation") {
  let timer;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** 瞬时的基础设施错误（ScreenCaptureKit/无效参数）自动重试 */
export async function withRetry(fn, { attempts = 3, delayMs = 350 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const transient = /ScreenCaptureKit|invalid parameter|-10005|timeout/i.test(String(err));
      if (!transient || i === attempts - 1) throw err;
      await sleep(delayMs);
    }
  }
  throw lastErr;
}
