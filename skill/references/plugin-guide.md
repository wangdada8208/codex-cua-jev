# MiniMax plugin packaging reference

`npm run package-plugin` builds a local MiniMax Code and Mavis plugin. The default output directory is `~/.minimax/plugins/codex-computer-use`. Set `MINIMAX_PLUGINS_DIR` to test the output in another directory.

The default package contains core desktop control only. It does not contain TypeSafe Jev files, the `jev-use` skill, or `.env.example`. No TypeSafe API key is required.

Build the optional Jev package:

```bash
npm run package-plugin -- --with-jev
```

Restore the default core-only package:

```bash
npm run package-plugin -- --without-jev
```

## Default generated structure

```text
codex-computer-use/
├── .minimax-plugin/
│   └── plugin.json
├── servers.mcp.json
├── icon.png                  # optional
├── icon-dark.png             # optional
├── bridge/
│   ├── server.mjs
│   ├── detect-paths.mjs
│   ├── elicitation.mjs
│   └── env.mjs
└── skills/
    └── codex-computer-use/
        └── SKILL.md
```

## Optional Jev files

`--with-jev` adds these files:

```text
├── .env.example
├── jev/
│   ├── decide.mjs
│   ├── loop.mjs
│   └── policy.mjs
└── skills/
    └── jev-use/
        └── SKILL.md
```

The two skills are intentionally different. `codex-computer-use` covers direct inspection and user-supervised control. `jev-use` covers the optional autonomous Jev loop.

## Key handling

Core desktop control does not need a TypeSafe key. Configure a key only when you enable Jev.

The packager never copies `.env.local`. If an old plugin directory already contains `.env.local`, the packager stops and prints the migration path. Move the key to the user key file and delete the plugin copy before packaging again:

```text
~/Library/Application Support/codex-cua-jev/.env
```

Set the file mode to `600`.

## Manifest

The manifest version is read from `package.json`. The current version is `1.1.0`. Icon fields are included only when the corresponding files exist. The manifest includes `skills/jev-use/SKILL.md` only when the package is built with `--with-jev` or when Jev is already enabled in the user configuration.

The generated `servers.mcp.json` uses the absolute path of the Node executable that ran the packager. This avoids depending on `PATH` inside a graphical agent.

## Validation

Before reporting success, the packager checks that:

- Required bridge, manifest, MCP, and direct-control skill files exist.
- Optional Jev files exist when Jev is enabled.
- Optional Jev files are absent when Jev is disabled.
- `plugin.json` is valid JSON and matches the `package.json` version.
- Manifest icon references exist.
- Generated skills do not contain `/path/to/codex-cua-jev` or an unreplaced `__PLUGIN_DIR__` marker.
- `.env.local` is absent.

## Permission mode

The packaged bridge uses `CODEX_CUA_ELICITATION_MODE=auto-accept` by default. Set the value to `forward` or `deny` in the environment before MiniMax starts the MCP server. Restart MiniMax after changing the setting.
