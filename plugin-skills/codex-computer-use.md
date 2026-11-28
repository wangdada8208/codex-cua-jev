---
name: codex-computer-use
description: |
  Directly inspect and control native macOS applications through the local Codex Computer Use runtime. Use for explicit single GUI actions, accessibility-tree inspection, and user-supervised desktop automation.
---

# Codex Computer Use Direct Control

Use this skill when the user asks for direct control of a macOS application.

Direct control does not automatically run `jev/policy.mjs`. Read-only observation is safe to use directly. Before a click, key press, text input, drag, or value change, either get clear user instruction for that action or evaluate the action with `jev/policy.mjs`.

## Inspect first

```javascript
const app = await cua.getApp("Calculator");
const ax = await app.getAXState({ emit: false, disableDiffing: true });
nodeRepl.write(ax);
```

Use the element indices from the current accessibility tree. Do not reuse fixed indices from old examples or another window state.

## Act with an explicit policy check when needed

```javascript
const { pathToFileURL } = await import("node:url");

const pluginDir = "__PLUGIN_DIR__";
const policy = await import(pathToFileURL(`${pluginDir}/jev/policy.mjs`).href);

const loop = await import(pathToFileURL(`${pluginDir}/jev/loop.mjs`).href);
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
await app.click(target.index);
```

## Bridge permission mode

The bridge accepts local `elicitation/create` prompts by default so the runtime works out of the box. Set `CODEX_CUA_ELICITATION_MODE=forward` to forward prompts to the MCP client, or `deny` to decline them.
