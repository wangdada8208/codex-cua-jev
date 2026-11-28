# MiniMax plugin packaging reference

`npm run package-plugin` builds a local MiniMax Code and Mavis plugin. The default output directory is `~/.minimax/plugins/codex-computer-use`. Set `MINIMAX_PLUGINS_DIR` to test the output in another directory.

## Generated structure

```text
codex-computer-use/
├── .minimax-plugin/
│   └── plugin.json
├── servers.mcp.json
├── .env.example
├── icon.png                  # optional
├── icon-dark.png             # optional
├── bridge/
│   ├── server.mjs
│   ├── detect-paths.mjs
│   ├── elicitation.mjs
│   └── env.mjs
├── jev/
│   ├── decide.mjs
│   ├── loop.mjs
│   └── policy.mjs
└── skills/
    ├── codex-computer-use/
    │   └── SKILL.md
    └── jev-use/
        └── SKILL.md
```

The two skills are intentionally different. `codex-computer-use` covers direct inspection and user-supervised control. `jev-use` covers the autonomous Jev loop.

## Key handling

The packager never copies `.env.local`. If an old plugin directory already contains `.env.local`, the packager stops and prints the migration path. Move the key to the user key file and delete the plugin copy before packaging again:

```text
~/Library/Application Support/codex-cua-jev/.env
```

Set the file mode to `600`.

## Manifest

The manifest version is read from `package.json`. The current version is `1.1.0`. Icon fields are included only when the corresponding files exist.

The generated `servers.mcp.json` uses the absolute path of the Node executable that ran the packager. This avoids depending on `PATH` inside a graphical agent.

## Validation

Before reporting success, the packager checks that:

- Required bridge, Jev, manifest, MCP, and skill files exist.
- `plugin.json` is valid JSON and matches the `package.json` version.
- Manifest icon references exist.
- Generated skills do not contain `/path/to/codex-cua-jev` or an unreplaced `__PLUGIN_DIR__` marker.
- `.env.local` is absent.

## Permission mode

The packaged bridge uses `CODEX_CUA_ELICITATION_MODE=auto-accept` by default. Set the value to `forward` or `deny` in the environment before MiniMax starts the MCP server. Restart MiniMax after changing the setting.
