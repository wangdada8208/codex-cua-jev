# codex-cua-jev

Bridge OpenAI Codex's native macOS Computer Use runtime to MCP-compatible AI agents. Core desktop control works without TypeSafe Jev. You can add Jev later for automatic multi-step decisions.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform: macOS](https://img.shields.io/badge/Platform-macOS-lightgrey.svg)](https://apple.com/macos)

[中文说明](README_zh.md) | [Universal Agent Guide](docs/universal-agent-guide.md)

## What it does

- Starts the local Codex Computer Use runtime as an MCP stdio server.
- Handles the runtime's `elicitation/create` permission messages.
- Cleans up the cursor overlay when the bridge exits.
- Installs agent configuration and a direct-control skill for supported agents.
- Offers TypeSafe Jev as an optional decision loop with a deterministic policy gate.

The Codex runtime runs locally. Core direct control does not send accessibility text to TypeSafe. When you explicitly run the optional Jev loop, the loop sends the goal, accessibility text, candidate labels, constraints, and recent actions to `https://api.typesafe.ai/v1/systemone`. It does not send screenshots.

## Default mode and optional Jev

The default installation uses direct, user-supervised desktop control. It does not require a TypeSafe API key. It does not install the optional Jev loop instructions or the MiniMax `jev-use` skill.

Jev is useful when you want:

- A multi-step desktop loop that chooses its own next actions.
- Policy guardrails for automatic clicks, typing, scrolling, and dragging.
- Structured model decisions plus an independent completion check.

Enable Jev for one agent:

```bash
node "$HOME/.codex-cua-jev/scripts/setup-agents.mjs" TARGET --with-jev
```

Replace `TARGET` with the agent target, such as `cursor`, `codex`, or `minimax`. The command records the opt-in in the user configuration file. For MiniMax and Mavis, it also repackages the plugin with the Jev files.

You can also enable or disable Jev for one shell session:

```bash
export CODEX_CUA_JEV_ENABLED=1
export CODEX_CUA_JEV_ENABLED=0
```

Store the TypeSafe key only when you enable Jev:

```bash
mkdir -p "$HOME/Library/Application Support/codex-cua-jev"
printf 'TYPESAFE_API_KEY=%s\n' 'your_key' > "$HOME/Library/Application Support/codex-cua-jev/.env"
chmod 600 "$HOME/Library/Application Support/codex-cua-jev/.env"
```

You can also export `TYPESAFE_API_KEY`. Repository-local `.env.local` remains supported for development. Do not copy it into a plugin directory.

Disable Jev and restore the default files:

```bash
node "$HOME/.codex-cua-jev/scripts/setup-agents.mjs" TARGET --without-jev
```

Direct Jev use remains supported for users who explicitly invoke `jev/decide.mjs` or `jev/loop.mjs`. The original policy checks and loop behavior are unchanged when Jev is enabled.

## Default permission behavior

The bridge uses `CODEX_CUA_ELICITATION_MODE=auto-accept` by default. This mode accepts every runtime permission prompt so the integration works without extra setup.

You can change the mode before starting the MCP server:

```bash
export CODEX_CUA_ELICITATION_MODE=forward   # forward prompts to the MCP client
export CODEX_CUA_ELICITATION_MODE=deny      # decline every prompt
export CODEX_CUA_ELICITATION_MODE=auto-accept
```

In `forward` mode, the bridge declines the prompt if the MCP client does not declare elicitation support. Restart the agent or MCP server after changing the setting.

The bridge does not pass the parent process environment to the upstream runtime. It uses a small allowlist. To pass an additional variable, name it explicitly:

```bash
export CODEX_CUA_ENV_ALLOWLIST="EXTRA_NAME,ANOTHER_NAME"
```

## Prerequisites

Core desktop control requires:

- macOS 14 Sonoma or newer.
- Desktop ChatGPT.app and Codex Computer Use.app.
- Node.js 20 or newer.
- Accessibility permission for the terminal or agent that starts the bridge.

Optional Jev automation also requires a TypeSafe API key from [console.typesafe.ai](https://console.typesafe.ai/keys).

## Install from a release tag

The installer pins the installation to a git ref. The default ref is `v1.2.0`.

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.2.0/scripts/install.sh | bash
```

The installer refuses to overwrite a non-empty directory that it did not create. It checks the existing git remote before updating. It stops when `git fetch` or checkout fails.

Use these settings to override the defaults:

```bash
export CODEX_CUA_JEV_DIR="$HOME/.codex-cua-jev"
export CODEX_CUA_JEV_REF="v1.2.0"
export CODEX_CUA_JEV_REPO="https://github.com/wangdada8208/codex-cua-jev.git"
```

Install or update one agent with optional Jev support:

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.2.0/scripts/install.sh | bash -s -- cursor --with-jev
```

After installation, run:

```bash
node "$HOME/.codex-cua-jev/scripts/doctor.mjs"
node "$HOME/.codex-cua-jev/scripts/doctor.mjs" --json --no-probe
```

In the default mode, `doctor` reports Jev as an optional inactive module. This state does not fail the core health check. After you enable Jev, `doctor` checks the Jev files and TypeSafe key.

## Agent support matrix

The setup script writes configuration with the absolute path of the current Node executable. Automatic configuration means the repository implements the writer and offline tests cover the file format. It does not mean that the agent's current GUI integration was verified on a real Mac.

| Agent | Target | Automatic configuration |
|---|---|---|
| Claude Code | `claude` | Yes, through `claude mcp add -s user` |
| Cursor | `cursor` | Yes |
| MiniMax Code / Mavis | `minimax` or `mavis` | Yes, as a local plugin |
| Codex CLI | `codex` | Yes |
| Windsurf | `windsurf` | Yes |
| Roo Code / Cline | `roo` or `cline` | Yes |
| Zed | `zed` | Yes |
| ZCode | `zcode` | Yes |
| PiCode | `pi` or `picode` | Yes |
| OpenCode | `opencode` | Yes |
| Devin | `devin` | Yes |
| Antigravity | `antigravity` | Yes, using `~/.gemini/config/mcp_config.json` |

Configure one agent explicitly:

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.2.0/scripts/install.sh | bash -s -- cursor
```

See [skill/references/agents-setup.md](skill/references/agents-setup.md) for file paths and manual examples.

## Use direct control

Use direct control for inspection and user-supervised single actions. Read the current accessibility tree before choosing an element:

```javascript
const app = await cua.getApp("Calculator");
const ax = await app.getAXState({ emit: false, disableDiffing: true });
nodeRepl.write(ax);
```

Element indices change when the window changes. Do not reuse fixed indices from examples. Ask for confirmation before irreversible or sensitive actions.

## Use the optional automation loop

Enable Jev first. Then run the loop inside the Codex CUA JavaScript execution environment:

```javascript
const { pathToFileURL } = await import("node:url");

const repoDir = "/path/to/codex-cua-jev";
const jevLoop = await import(pathToFileURL(`${repoDir}/jev/loop.mjs`).href);

const preview = await jevLoop.runTask({
  driver: jevLoop.createCuaDriver(cua),
  appName: "Calculator",
  goal: "calculate 125 * 8",
  dryRun: true,
  maxSteps: 5,
});
nodeRepl.write(preview);
```

Run with `dryRun: false` only after the user approves the preview. Pass `verify` when the task has a visible end state. If `verify` is absent, a model-reported completion is returned as `done_unverified`.

## Safety boundaries

Default direct control does not automatically run the Jev policy gate. Use it for explicit user-supervised actions. Ask before deletion, sending, payment, authorization, sharing, installation, system settings changes, credentials, or other irreversible actions.

When Jev is enabled, the autonomous loop runs the policy gate. The gate stops or asks for confirmation for deletion, sending, payment, authorization, sharing, installation, system settings, missing action parameters, repeated no-change actions, low confidence, disallowed applications, and budget exhaustion.

## Runtime compatibility

The bridge depends on private file layout and environment settings inside ChatGPT.app and Codex Computer Use.app. No real-device compatibility matrix is bundled yet. Run `npm run doctor` on macOS to record the detected versions and probe the runtime.

## License

MIT License. See [LICENSE](LICENSE).
