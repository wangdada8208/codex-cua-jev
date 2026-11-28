# codex-cua-jev

Bridge OpenAI Codex's native macOS Computer Use runtime to MCP-compatible AI agents. Use TypeSafe Jev to choose actions from the macOS Accessibility tree instead of guessing screen coordinates.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform: macOS](https://img.shields.io/badge/Platform-macOS-lightgrey.svg)](https://apple.com/macos)

[中文说明](README_zh.md) | [Universal Agent Guide](docs/universal-agent-guide.md)

## What it does

- Starts the local Codex Computer Use runtime as an MCP stdio server.
- Handles the runtime's `elicitation/create` permission messages.
- Cleans up the cursor overlay when the bridge exits.
- Provides a Jev decision loop with a deterministic policy gate.
- Installs agent configuration and skills for supported agents.

The Codex runtime runs locally. The Jev decision loop is not offline. It sends the goal, accessibility text, candidate labels, constraints, and recent actions to `https://api.typesafe.ai/v1/systemone`. It does not send screenshots.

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

- macOS 14 Sonoma or newer.
- Desktop ChatGPT.app and Codex Computer Use.app.
- Node.js 20 or newer.
- Accessibility permission for the terminal or agent that starts the bridge.
- A TypeSafe API key from [console.typesafe.ai](https://console.typesafe.ai/keys).

Store the key in the user key file instead of a plugin directory:

```bash
mkdir -p "$HOME/Library/Application Support/codex-cua-jev"
printf 'TYPESAFE_API_KEY=%s\n' 'your_key' > "$HOME/Library/Application Support/codex-cua-jev/.env"
chmod 600 "$HOME/Library/Application Support/codex-cua-jev/.env"
```

You can also export `TYPESAFE_API_KEY`. Repository-local `.env.local` remains supported for development. Do not copy it into a plugin directory.

## Install from a release tag

The installer pins the installation to a git ref. The default ref is `v1.1.0`.

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash
```

The installer refuses to overwrite a non-empty directory that it did not create. It checks the existing git remote before updating. It stops when `git fetch` or checkout fails.

Use these settings to override the defaults:

```bash
export CODEX_CUA_JEV_DIR="$HOME/.codex-cua-jev"
export CODEX_CUA_JEV_REF="v1.1.0"
export CODEX_CUA_JEV_REPO="https://github.com/wangdada8208/codex-cua-jev.git"
```

After installation, run:

```bash
node "$HOME/.codex-cua-jev/scripts/doctor.mjs"
node "$HOME/.codex-cua-jev/scripts/doctor.mjs" --json --no-probe
```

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
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash -s -- cursor
```

See [skill/references/agents-setup.md](skill/references/agents-setup.md) for file paths and manual examples.

## Use the automation loop

Run the loop inside the Codex CUA JavaScript execution environment:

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

Workflow A, the autonomous Jev loop, runs the policy gate. Workflow B, direct control, remains available for user-supervised actions but does not automatically run the policy gate. The skill shows how to call `evaluatePolicy()` before a direct action.

The policy gate stops or asks for confirmation for deletion, sending, payment, authorization, sharing, installation, system settings, missing action parameters, repeated no-change actions, low confidence, disallowed applications, and budget exhaustion.

## Runtime compatibility

The bridge depends on private file layout and environment settings inside ChatGPT.app and Codex Computer Use.app. No real-device compatibility matrix is bundled yet. Run `npm run doctor` on macOS to record the detected versions and probe the runtime.

## License

MIT License. See [LICENSE](LICENSE).
