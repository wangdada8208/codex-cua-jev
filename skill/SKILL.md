---
name: codex-cua-jev
description: |
  Operate native macOS desktop applications through the local Codex Computer Use runtime. Use for macOS GUI automation, accessibility-tree inspection, direct user-supervised actions, and multi-step Jev-guided desktop workflows.
---

# Codex CUA + Jev Desktop Automation

This skill combines two engines:

1. **Codex Computer Use** reads the macOS Accessibility tree and performs native clicks, typing, key presses, scrolling, and dragging.
2. **TypeSafe Jev** chooses the next element and action from structured accessibility text. The policy gate in `jev/policy.mjs` then decides whether that action can proceed.

Accessibility text, the goal, constraints, recent actions, and candidate labels are sent to `https://api.typesafe.ai/v1/systemone` when the Jev loop runs. Screenshots are not sent by this loop.

## Bridge permission prompts

The bridge accepts local `elicitation/create` prompts by default. This keeps the packaged integration usable without extra setup.

Set `CODEX_CUA_ELICITATION_MODE` to change that behavior:

- `auto-accept`: default. The bridge accepts every runtime prompt.
- `forward`: the bridge forwards prompts to the MCP client. If the client does not declare elicitation support, the bridge declines the prompt.
- `deny`: the bridge declines every runtime prompt.

Choose `forward` or `deny` when you want stricter control. Restart the MCP server after changing the setting.

## Workflow A: autonomous Jev loop

Workflow A is available by default. It uses the policy gate. Use it for multi-step tasks.

First run a preview:

```javascript
const { pathToFileURL } = await import("node:url");

const repoDir = "/path/to/codex-cua-jev";
const jevLoop = await import(pathToFileURL(`${repoDir}/jev/loop.mjs`).href);

const preview = await jevLoop.runTask({
  driver: jevLoop.createCuaDriver(cua),
  appName: "Calendar",
  goal: "switch the calendar to the previous month",
  dryRun: true,
  maxSteps: 5,
});
nodeRepl.write(preview);
```

After the user approves the preview, run with `dryRun: false`. Pass `verify` when the task has a visible end state:

```javascript
const result = await jevLoop.runTask({
  driver: jevLoop.createCuaDriver(cua),
  appName: "Calendar",
  goal: "switch the calendar to the previous month",
  dryRun: false,
  maxSteps: 5,
  verify: (ax) => ax.includes("August 2026"),
  resources: {},
});
nodeRepl.write(result);
```

If `verify` is absent and Jev reports completion, the result is `done_unverified`. Treat that result as unconfirmed.

### Resources for actions

`resources` supplies data that Jev must not invent:

```javascript
resources: {
  text: "text to type",
  key: "Return",
  direction: "down",
  at: [120, 240],
  from: [100, 100],
  to: [300, 100],
}
```

Required values are enforced before execution:

- `click_at` requires `at`.
- `drag` requires `from` and `to`.
- `type_text` and `set_value` require `text`.
- `press_key` requires `key`. There is no default key.

`resources` can also be a callback. The callback runs once per step before Jev selection and receives `(step, null)`. It must prepare every value needed by that step.

## Workflow B: direct control

Workflow B is available by default. It uses the native `cua` bindings directly.

Direct control does not automatically run `jev/policy.mjs`. Read-only inspection can run directly. Before a click, key press, text input, drag, or value change, use one of these safeguards:

1. Get a clear user instruction for that specific action.
2. Run the action through `evaluatePolicy()` yourself.

### Inspect the current accessibility tree

```javascript
const app = await cua.getApp("Calculator");
const ax = await app.getAXState({ emit: false, disableDiffing: true });
nodeRepl.write(ax);
```

Element indices change when the window changes. Read the current tree before every action. Do not reuse fixed indices from examples.

### Direct action with an explicit policy check

```javascript
const { pathToFileURL } = await import("node:url");

const repoDir = "/path/to/codex-cua-jev";
const policy = await import(pathToFileURL(`${repoDir}/jev/policy.mjs`).href);

const loop = await import(pathToFileURL(`${repoDir}/jev/loop.mjs`).href);
const app = await cua.getApp("Calculator");
const ax = await app.getAXState({ emit: false, disableDiffing: true });
const target = loop.parseAX(ax).find((node) =>
  node.role === "button" && /Equals/.test(node.label)
);
if (!target) throw new Error("The Equals button is not visible");

const decision = {
  action: "click_element",
  targetIndex: target.index,
  targetLabel: `${target.role}: ${target.label}`,
  confidence: 1,
  risk: 0,
  done: 0,
};
const gate = policy.evaluatePolicy({ decision, appName: "Calculator" });
if (gate.verdict !== "proceed") {
  throw new Error(`Policy stopped this action: ${gate.reasons.join("; ")}`);
}
await app.click(decision.targetIndex);
```

Choose the target from the current accessibility tree. If the user explicitly instructed the exact action, say that the direct action is user-supervised and does not automatically use the policy gate.

## Policy boundaries

The policy gate stops or asks for confirmation when:

- The target text suggests deletion, sending, payment, authorization, sharing, installation, or system settings changes.
- The risk score crosses the threshold.
- The application is outside `DEFAULT_ALLOWED_APPS`.
- Required coordinates, text, keys, or target elements are missing.
- The same action repeatedly leaves the interface unchanged.
- The total time or step budget is exhausted.

Workflow B does not enforce these boundaries unless you call `evaluatePolicy()` or another check yourself.

## Recovery guide

- If the bridge reports missing runtime paths, install or update desktop ChatGPT.app and Codex Computer Use, then run `npm run doctor`.
- If macOS asks for Accessibility or Screen Recording permission, grant the permission to the terminal or agent that starts the bridge, then restart that agent.
- If no candidates are found, the application may not expose enough Accessibility information. Ask the user to use another application or perform the step manually.
- If the upstream ChatGPT.app layout changes, run `npm run doctor` and compare the reported versions with the support matrix in the README.
- If a task ends as `done_unverified`, inspect the screen or provide a `verify` function before reporting success.

## Bundled references

- `references/agents-setup.md`: setup instructions and the agent support matrix.
- `references/plugin-guide.md`: MiniMax Code and Mavis plugin packaging.
