# Agent setup reference

This reference lists the configuration written by `scripts/setup-agents.mjs`. Use the automated installer when possible. It writes JSON atomically, keeps a timestamped backup, and uses the absolute path of the current Node executable.

## Automated setup

Install from the release tag:

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash
```

Configure one agent:

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash -s -- cursor
```

Supported target names are `all`, `claude`, `cursor`, `minimax`, `mavis`, `codex`, `windsurf`, `roo`, `cline`, `zed`, `zcode`, `pi`, `picode`, `opencode`, `devin`, and `antigravity`.

The default mode installs core desktop control only. It does not require TypeSafe Jev or a TypeSafe API key.

Enable the optional Jev module for one agent:

```bash
node "$HOME/.codex-cua-jev/scripts/setup-agents.mjs" cursor --with-jev
```

Disable it and restore the default skill files:

```bash
node "$HOME/.codex-cua-jev/scripts/setup-agents.mjs" cursor --without-jev
```

The flag writes the choice to the user configuration file. You can also set `CODEX_CUA_JEV_ENABLED=1` or `CODEX_CUA_JEV_ENABLED=0` for one shell session.

## Support matrix

| Agent | Target | Configuration location | Status |
|---|---|---|---|
| Claude Code | `claude` | Claude user-scope MCP registration | Automatic through the Claude CLI |
| Cursor | `cursor` | `~/.cursor/mcp.json` | Automatic |
| MiniMax Code / Mavis | `minimax`, `mavis` | `~/.minimax/plugins/codex-computer-use` | Automatic local plugin |
| Codex CLI | `codex` | `~/.codex/config.toml` | Automatic |
| Windsurf | `windsurf` | `~/.codeium/windsurf/mcp_config.json` | Automatic |
| Roo Code / Cline | `roo`, `cline` | `cline_mcp_settings.json` | Automatic |
| Zed | `zed` | `~/.config/zed/settings.json` | Automatic |
| ZCode | `zcode` | `~/.zcode/mcp.json` | Automatic |
| PiCode | `pi`, `picode` | `~/.pi/agent/mcp.json` | Automatic |
| OpenCode | `opencode` | `~/.config/opencode/opencode.json` | Automatic |
| Devin | `devin` | `~/.config/devin/mcp_config.json` | Automatic |
| Antigravity | `antigravity` | `~/.gemini/config/mcp_config.json` | Automatic |

Automatic means the writer is implemented and covered by offline tests. Real GUI behavior still requires the macOS `npm run doctor` check.

## Optional Jev key configuration

Core desktop control does not use this key. Configure it only after enabling Jev.

Do not put plaintext keys in plugin directories. Use the user key file:

```bash
mkdir -p "$HOME/Library/Application Support/codex-cua-jev"
printf 'TYPESAFE_API_KEY=%s\n' 'your_key' > "$HOME/Library/Application Support/codex-cua-jev/.env"
chmod 600 "$HOME/Library/Application Support/codex-cua-jev/.env"
```

You can also export `TYPESAFE_API_KEY` before starting the agent.

## Claude Code

Use the CLI so the server is registered at user scope:

```bash
claude mcp add -s user codex-computer-use -- /absolute/path/to/node /absolute/path/to/codex-cua-jev/bridge/server.mjs
claude mcp get codex-computer-use
```

Do not write `~/.claude/config.json` for current Claude Code versions. That file is not the verified user-scope MCP registration path.

## Standard `mcpServers` JSON shape

Cursor, Windsurf, Roo Code, ZCode, PiCode, Devin, and Antigravity use this shape, although their file paths differ:

```json
{
  "mcpServers": {
    "codex-computer-use": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/codex-cua-jev/bridge/server.mjs"]
    }
  }
}
```

## Codex CLI

`~/.codex/config.toml`:

```toml
[mcp_servers.codex-computer-use]
command = "/absolute/path/to/node"
args = ["/absolute/path/to/codex-cua-jev/bridge/server.mjs"]
```

## Zed

`~/.config/zed/settings.json`:

```json
{
  "context_servers": {
    "codex-computer-use": {
      "command": {
        "path": "/absolute/path/to/node",
        "args": ["/absolute/path/to/codex-cua-jev/bridge/server.mjs"]
      }
    }
  }
}
```

## OpenCode

`~/.config/opencode/opencode.json` uses the current nested server shape:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "codex-computer-use": {
        "type": "local",
        "command": ["/absolute/path/to/node", "/absolute/path/to/codex-cua-jev/bridge/server.mjs"]
      }
    }
  }
}
```

## MiniMax Code and Mavis

Run the plugin packager:

```bash
cd /absolute/path/to/codex-cua-jev
npm run package-plugin
```

The default package contains only `codex-computer-use` for direct inspection and user-supervised control. Add optional Jev support:

```bash
npm run package-plugin -- --with-jev
```

The optional package also contains `jev-use` for the autonomous Jev loop. Remove the optional files and restore the default package:

```bash
npm run package-plugin -- --without-jev
```

The packager does not copy `.env.local`.

## Permission mode

The bridge uses `auto-accept` by default. To forward or deny permission prompts, set the mode in the environment that starts the agent:

```bash
export CODEX_CUA_ELICITATION_MODE=forward
```

Valid values are `auto-accept`, `forward`, and `deny`.
