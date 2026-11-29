# Universal agent installation guide

Use the release-tagged installer on macOS:

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.2.0/scripts/install.sh | bash
```

The default installation configures core desktop control only. It does not require TypeSafe Jev or a TypeSafe API key.

Configure one agent instead of every detected agent:

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.2.0/scripts/install.sh | bash -s -- cursor
```

Replace `cursor` with one of these targets:

```text
claude, cursor, minimax, mavis, codex, windsurf, roo, cline,
zed, zcode, pi, picode, opencode, devin, antigravity
```

The installer uses the pinned `v1.2.0` ref by default. It does not delete a non-empty directory that it did not create. Set `CODEX_CUA_JEV_REF` only when you intentionally want another tag, branch, or commit. Set `CODEX_CUA_JEV_REPO` only for a controlled mirror or local test repository.

After installation, run the doctor check:

```bash
node "$HOME/.codex-cua-jev/scripts/doctor.mjs"
```

In the default mode, the doctor reports Jev as an optional inactive module. This state does not fail the core health check.

## Optional Jev

TypeSafe Jev is a decision service for automatic multi-step desktop workflows. Add it when you need automatic action selection, policy guardrails, or structured completion decisions.

Enable Jev for one agent:

```bash
node "$HOME/.codex-cua-jev/scripts/setup-agents.mjs" TARGET --with-jev
```

Then configure `TYPESAFE_API_KEY`. Disable Jev and restore the default files:

```bash
node "$HOME/.codex-cua-jev/scripts/setup-agents.mjs" TARGET --without-jev
```

You can also pass `--with-jev` or `--without-jev` to `scripts/install.sh`.

## Agent prompts

You can paste this prompt into a supported agent:

```text
Install codex-cua-jev with the release-tagged installer:
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.2.0/scripts/install.sh | bash -s -- TARGET
Replace TARGET with this agent's target name. Then run the doctor script and report any failed check without changing my real home directory unless I approve it. Do not enable the optional Jev module unless I explicitly ask for it.
```

Use the detailed file matrix in [../skill/references/agents-setup.md](../skill/references/agents-setup.md) when manual configuration is necessary.

## Permission mode

The bridge accepts runtime permission prompts by default. To change that behavior, set `CODEX_CUA_ELICITATION_MODE` to `forward` or `deny` before the agent starts the MCP server. The default is `auto-accept`. The upstream child uses an environment allowlist; extra variables must be named in `CODEX_CUA_ENV_ALLOWLIST`.
