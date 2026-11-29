---
name: codex-cua-jev
description: |
  Operate native macOS desktop applications through the local Codex Computer Use runtime. Use for macOS GUI automation, accessibility-tree inspection, and direct user-supervised actions. Use the optional Jev loop only after the user explicitly enables it.
---

# Codex Computer Use desktop control

The default mode uses Codex Computer Use directly. It does not require TypeSafe Jev, a TypeSafe API key, or network access to TypeSafe.

Jev is not enabled by default. Do not run `jev/loop.mjs` or send accessibility text to TypeSafe unless the user explicitly enables Jev.

## Bridge permission prompts

The bridge accepts local `elicitation/create` prompts by default. This keeps the packaged integration usable without extra setup.

Set `CODEX_CUA_ELICITATION_MODE` to change that behavior:

- `auto-accept`: default. The bridge accepts every runtime prompt.
- `forward`: the bridge forwards prompts to the MCP client. If the client does not declare elicitation support, the bridge declines the prompt.
- `deny`: the bridge declines every runtime prompt.

Choose `forward` or `deny` when you want stricter control. Restart the MCP server after changing the setting.

## Direct control workflow

Direct control uses the native `cua` bindings. Read-only inspection can run directly.

Before a click, key press, text input, drag, or value change, get a clear user instruction for that specific action. The default mode does not include the Jev policy gate. Ask for confirmation before deletion, sending, payment, authorization, sharing, installation, system settings changes, credentials, or other irreversible actions.

### Inspect the current accessibility tree

```javascript
const app = await cua.getApp("Calculator");
const ax = await app.getAXState({ emit: false, disableDiffing: true });
nodeRepl.write(ax);
```

Element indices change when the window changes. Read the current tree before every action. Do not reuse fixed indices from examples.

### Perform a user-supervised action

Choose the target from the current accessibility tree. Then call the native method that matches the user's instruction:

```javascript
const app = await cua.getApp("Calculator");
const ax = await app.getAXState({ emit: false, disableDiffing: true });
nodeRepl.write(ax);

// After the user confirms the exact target and action:
// await app.click(index);
// await app.typeText(text);
// await app.pressKey(key);
```

Say that the action is user-supervised. Do not describe it as policy-checked unless the optional Jev policy gate actually ran.

## Optional Jev automation

TypeSafe Jev is an optional decision service. It chooses the next element and action from structured accessibility text. The bundled policy gate can then stop risky actions or ask for confirmation.

Consider Jev when the user asks for:

- A multi-step desktop loop that chooses its own next actions.
- Action policy guardrails for those automatic choices.
- Structured model decisions plus an independent completion check.

When the Jev loop runs, it sends the goal, accessibility text, candidate labels, constraints, and recent actions to `https://api.typesafe.ai/v1/systemone`. It does not send screenshots. A TypeSafe API key is required.

Enable Jev for one agent:

```bash
node /path/to/codex-cua-jev/scripts/setup-agents.mjs TARGET --with-jev
```

Replace `TARGET` with the agent target, such as `cursor`, `codex`, or `minimax`. The command installs `references/jev-loop.md` and records the opt-in in the user configuration file.

Store the TypeSafe key in the user key file:

```bash
mkdir -p "$HOME/Library/Application Support/codex-cua-jev"
printf 'TYPESAFE_API_KEY=%s\n' 'your_key' > "$HOME/Library/Application Support/codex-cua-jev/.env"
chmod 600 "$HOME/Library/Application Support/codex-cua-jev/.env"
```

After enabling Jev, read `references/jev-loop.md` before using the loop.

Disable Jev and restore the default skill files:

```bash
node /path/to/codex-cua-jev/scripts/setup-agents.mjs TARGET --without-jev
```

You can also set `CODEX_CUA_JEV_ENABLED=1` or `CODEX_CUA_JEV_ENABLED=0` for a single command or shell session.

## Recovery guide

- If the bridge reports missing runtime paths, install or update desktop ChatGPT.app and Codex Computer Use, then run `npm run doctor`.
- If macOS asks for Accessibility or Screen Recording permission, grant the permission to the terminal or agent that starts the bridge, then restart that agent.
- If no candidates are found, the application may not expose enough Accessibility information. Ask the user to use another application or perform the step manually.
- If the upstream ChatGPT.app layout changes, run `npm run doctor` and compare the reported versions with the support matrix in the README.
- If Jev is not enabled, `doctor` reports it as an optional inactive module. This state is healthy for core desktop control.

## Bundled references

- `references/agents-setup.md`: setup instructions and the agent support matrix.
- `references/plugin-guide.md`: MiniMax Code and Mavis plugin packaging.
- `references/jev-loop.md`: optional Jev loop instructions. This file is installed only after `--with-jev` is used.
