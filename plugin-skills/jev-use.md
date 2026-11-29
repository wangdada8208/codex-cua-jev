---
name: jev-use
description: |
  Run the autonomous TypeSafe Jev decision loop for multi-step macOS GUI tasks. Use when the user asks the agent to plan and execute a desktop workflow with accessibility-tree decisions and policy checks.
---

# Jev Autonomous Loop

Use this skill only after the user explicitly enables Jev and configures `TYPESAFE_API_KEY`. Use it for multi-step macOS GUI automation. The loop reads the accessibility tree, sends structured candidate data to TypeSafe Jev, applies `jev/policy.mjs`, and executes the next action through Codex Computer Use.

Accessibility text and task context are sent to `https://api.typesafe.ai/v1/systemone`. Screenshots are not sent by this loop.

```javascript
const { pathToFileURL } = await import("node:url");

const pluginDir = "__PLUGIN_DIR__";
const jevLoop = await import(pathToFileURL(`${pluginDir}/jev/loop.mjs`).href);

const preview = await jevLoop.runTask({
  driver: jevLoop.createCuaDriver(cua),
  appName: "Calendar",
  goal: "switch the calendar to the previous month",
  dryRun: true,
  maxSteps: 5,
});
nodeRepl.write(preview);
```

After the user approves the preview, run again with `dryRun: false`. Pass a `verify` function when the task has a visible end state.

`resources` can provide `text`, `key`, `direction`, `at`, `from`, and `to` values. Coordinate and keyboard actions require those values. The loop does not invent missing coordinates or keys.
