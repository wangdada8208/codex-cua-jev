---
name: codex-computer-use
description: |
  Directly inspect and control native macOS applications through the local Codex Computer Use runtime. Use for explicit single GUI actions, accessibility-tree inspection, and user-supervised desktop automation.
---

# Codex Computer Use Direct Control

Use this skill when the user asks for direct control of a macOS application.

The default plugin does not include TypeSafe Jev or its policy gate. Read-only observation is safe to use directly. Before a click, key press, text input, drag, or value change, get clear user instruction for that exact action. Ask for confirmation before deletion, sending, payment, authorization, sharing, installation, system settings changes, credentials, or other irreversible actions.

## Inspect first

```javascript
const app = await cua.getApp("Calculator");
const ax = await app.getAXState({ emit: false, disableDiffing: true });
nodeRepl.write(ax);
```

Use the element indices from the current accessibility tree. Do not reuse fixed indices from old examples or another window state.

## Act only after user confirmation

Choose the target in the current accessibility tree. Then perform the exact action the user approved:

```javascript
const app = await cua.getApp("Calculator");
const ax = await app.getAXState({ emit: false, disableDiffing: true });
nodeRepl.write(ax);

// After the user confirms the exact target and action:
// await app.click(index);
// await app.typeText(text);
// await app.pressKey(key);
```

Do not describe the action as policy-checked unless the optional Jev policy gate actually ran.

## Optional Jev support

TypeSafe Jev is optional. Add it when the user wants multi-step automatic decisions or policy guardrails:

```bash
npm run package-plugin -- --with-jev
```

Run the command from the repository checkout.

Then configure `TYPESAFE_API_KEY`. The `jev-use` skill appears only in the optional Jev package.

## Bridge permission mode

The bridge accepts local `elicitation/create` prompts by default so the runtime works out of the box. Set `CODEX_CUA_ELICITATION_MODE=forward` to forward prompts to the MCP client, or `deny` to decline them.
