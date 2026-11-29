# Optional Jev loop reference

Use this reference only after the user explicitly enables Jev. The loop reads the accessibility tree, sends structured candidate data to TypeSafe Jev, applies `jev/policy.mjs`, and executes the next action through Codex Computer Use.

Accessibility text, the goal, constraints, recent actions, and candidate labels are sent to `https://api.typesafe.ai/v1/systemone`. Screenshots are not sent by this loop.

## Prerequisites

- Jev was enabled with `--with-jev` or `CODEX_CUA_JEV_ENABLED=1`.
- `TYPESAFE_API_KEY` is available in the environment, the user key file, or a development `.env.local` file.
- The user knows that structured accessibility text is sent to TypeSafe.

## Autonomous loop

Run the loop inside the Codex CUA JavaScript execution environment. First run a preview:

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

## Resources for actions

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

## Direct action with an explicit policy check

When Jev is installed, you can use the policy gate for a direct action. The gate is a local pure function. It does not call TypeSafe by itself.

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
const gate = policy.evaluatePolicy({ decision, app: "Calculator" });
if (gate.verdict !== "proceed") {
  throw new Error(`Policy stopped this action: ${gate.reasons.join("; ")}`);
}
await app.click(decision.targetIndex);
```

## Policy boundaries

The policy gate stops or asks for confirmation when:

- The target text suggests deletion, sending, payment, authorization, sharing, installation, or system settings changes.
- The risk score crosses the threshold.
- The application is outside `DEFAULT_ALLOWED_APPS`.
- Required coordinates, text, keys, or target elements are missing.
- The same action repeatedly leaves the interface unchanged.
- The total time or step budget is exhausted.

Direct control does not enforce these boundaries unless you call `evaluatePolicy()` or another check yourself.

## Disable Jev

Disable Jev for one agent and restore the default skill files:

```bash
node /path/to/codex-cua-jev/scripts/setup-agents.mjs TARGET --without-jev
```
