#!/usr/bin/env bash
set -euo pipefail

echo "=================================================="
echo "  codex-cua-jev Universal Agent Installer"
echo "=================================================="

AGENT_TARGET="${1:-all}"
if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  cat <<'HELP'
Usage: install.sh [agent]

Agents: all, claude, cursor, minimax, mavis, codex, windsurf, roo, cline,
        zed, zcode, pi, picode, opencode, devin, antigravity

Environment:
  CODEX_CUA_JEV_DIR  Installation directory. Default: $HOME/.codex-cua-jev
  CODEX_CUA_JEV_REF  Git tag, branch, or commit to install. Default: v1.1.0
  CODEX_CUA_JEV_REPO Git repository URL. Default: upstream GitHub repository
HELP
  exit 0
fi

# 1. OS verification
if [[ "$(uname)" != "Darwin" ]]; then
  echo "Error: codex-cua-jev requires macOS because it bridges official macOS Computer Use." >&2
  exit 1
fi

# 2. Node.js check
if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is required but not installed. Please install Node.js 20 or newer." >&2
  exit 1
fi

NODE_MAJOR=$(node -v | cut -d'.' -f1 | tr -d 'v')
if (( NODE_MAJOR < 20 )); then
  echo "Error: Node.js version 20 or newer is required. Found: $(node -v)" >&2
  exit 1
fi

# 3. macOS ChatGPT.app check
if [[ ! -d "/Applications/ChatGPT.app" && ! -d "$HOME/Applications/ChatGPT.app" ]]; then
  echo "Warning: Official ChatGPT.app not found in /Applications or ~/Applications."
  echo "Please make sure official desktop ChatGPT is installed to provide the CUA runtime."
fi

# 4. Resolve destination and pinned source
INSTALL_DIR="${CODEX_CUA_JEV_DIR:-$HOME/.codex-cua-jev}"
REPO_URL="${CODEX_CUA_JEV_REPO:-https://github.com/wangdada8208/codex-cua-jev.git}"
INSTALL_REF="${CODEX_CUA_JEV_REF:-v1.1.0}"

normalize_repo_url() {
  local url="$1"
  url="${url%/}"
  url="${url%.git}"
  url="${url#ssh://git@github.com/}"
  url="${url#git@github.com:}"
  url="${url#https://github.com/}"
  printf 'github.com/%s' "$url"
}

checkout_ref() {
  local target=""
  if git -C "$INSTALL_DIR" rev-parse --verify --quiet "$INSTALL_REF^{commit}" >/dev/null; then
    target="$INSTALL_REF"
  elif git -C "$INSTALL_DIR" rev-parse --verify --quiet "refs/remotes/origin/$INSTALL_REF^{commit}" >/dev/null; then
    target="origin/$INSTALL_REF"
  else
    echo "Error: git ref '$INSTALL_REF' was not found in $REPO_URL." >&2
    echo "Use a release tag, branch, or commit that exists in the repository." >&2
    return 1
  fi

  if ! git -C "$INSTALL_DIR" checkout --detach "$target"; then
    echo "Error: could not checkout '$INSTALL_REF'. Commit or move local changes in $INSTALL_DIR first." >&2
    return 1
  fi
}

if [[ -e "$INSTALL_DIR" && ! -d "$INSTALL_DIR" ]]; then
  echo "Error: installation path exists and is not a directory: $INSTALL_DIR" >&2
  echo "Choose an empty directory or a directory created by this installer." >&2
  exit 1
fi

if [[ -d "$INSTALL_DIR/.git" ]]; then
  REMOTE_URL="$(git -C "$INSTALL_DIR" remote get-url origin 2>/dev/null || true)"
  if [[ "$(normalize_repo_url "$REMOTE_URL")" != "$(normalize_repo_url "$REPO_URL")" ]]; then
    echo "Error: $INSTALL_DIR is a git repository, but it is not a codex-cua-jev installation." >&2
    echo "Refusing to modify it. Set CODEX_CUA_JEV_DIR to an empty directory." >&2
    exit 1
  fi

  echo "Updating existing installation at $INSTALL_DIR..."
  if ! git -C "$INSTALL_DIR" fetch origin --tags; then
    echo "Error: git fetch failed. Installation was not updated." >&2
    exit 1
  fi
  checkout_ref
else
  if [[ -d "$INSTALL_DIR" && -n "$(ls -A "$INSTALL_DIR" 2>/dev/null)" ]]; then
    echo "Error: installation directory exists and is not empty: $INSTALL_DIR" >&2
    echo "Refusing to remove or overwrite it. Choose an empty directory or move the contents yourself." >&2
    exit 1
  fi

  echo "Cloning codex-cua-jev into $INSTALL_DIR..."
  git clone "$REPO_URL" "$INSTALL_DIR"
  checkout_ref
fi

INSTALLED_COMMIT=$(git -C "$INSTALL_DIR" rev-parse --short=12 HEAD)
echo "Installed ref: $INSTALL_REF ($INSTALLED_COMMIT)"

if [[ -f "$INSTALL_DIR/.env.local" ]]; then
  chmod 600 "$INSTALL_DIR/.env.local" || true
fi

# 5. Run setup
echo "Running automatic agent configuration..."
node "$INSTALL_DIR/scripts/setup-agents.mjs" "$AGENT_TARGET"

echo "=================================================="
echo "  Installation Complete!"
echo "=================================================="
echo "Location: $INSTALL_DIR"
echo "Next step: export TYPESAFE_API_KEY=your_key, or create $HOME/Library/Application Support/codex-cua-jev/.env with mode 600"
echo ""
