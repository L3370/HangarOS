#!/usr/bin/env bash
set -euo pipefail

# HangarOS One-Stop-Shop Standalone Installer
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/L3370/HangarOS/main/install.sh | bash
#   ./install.sh [--dir ~/HangarOS] [--yes] [--vault ~/DroneCatalog] [--slicer OrcaSlicer] [--port 8000] [--install-service|--no-service] [--install-app|--no-app]

REPO_URL="${HANGAR_REPO_URL:-https://github.com/L3370/HangarOS.git}"
DEFAULT_INSTALL_DIR="${HANGAR_INSTALL_DIR:-$HOME/HangarOS}"
INSTALL_DIR=""
NON_INTERACTIVE=0
FORWARD_ARGS=()

info()  { printf "\033[1;32m==>\033[0m %s\n" "$*"; }
warn()  { printf "\033[1;33m[!]\033[0m %s\n" "$*"; }
error() { printf "\033[1;31m[x]\033[0m %s\n" "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir)
      [[ $# -ge 2 ]] || error "--dir requires a path argument"
      INSTALL_DIR="$2"
      shift 2
      ;;
    --yes|-y)
      NON_INTERACTIVE=1
      FORWARD_ARGS+=("$1")
      shift
      ;;
    -h|--help)
      cat <<'EOF'
HangarOS Standalone Installer

Options:
  --dir <path>         Where to clone/install HangarOS (default: ~/HangarOS)
  --yes, -y            Run non-interactively with defaults/flags
  --vault <path>       Vault directory for DB, photos, and STLs (default: ~/DroneCatalog)
  --slicer <name>      Default macOS slicer app name (default: auto-detected or OrcaSlicer)
  --host <host>        Bind host (default: 127.0.0.1)
  --port <port>        Bind port (default: 8000)
  --install-service    Install macOS LaunchAgent (auto-start at login)
  --no-service         Skip macOS LaunchAgent
  --install-app        Install ~/Applications/HangarOS.app launcher
  --no-app             Skip ~/Applications/HangarOS.app launcher
EOF
      exit 0
      ;;
    *)
      FORWARD_ARGS+=("$1")
      shift
      ;;
  esac
done

if [[ "$(uname -s)" != "Darwin" ]]; then
  warn "HangarOS is built for macOS (Apple Silicon). Continuing anyway, but macOS-specific features may be skipped."
fi

if ! command -v git >/dev/null 2>&1; then
  error "git is required. Install Xcode Command Line Tools first: xcode-select --install"
fi

# Detect if we're already running from inside a HangarOS repo checkout
SCRIPT_DIR=""
if [[ -n "${BASH_SOURCE[0]:-}" && -f "${BASH_SOURCE[0]}" ]]; then
  SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
fi

if [[ -z "$INSTALL_DIR" && -n "$SCRIPT_DIR" && -f "$SCRIPT_DIR/setup.sh" && -d "$SCRIPT_DIR/drone-tracker/backend" ]]; then
  TARGET_DIR="$SCRIPT_DIR"
  info "Running inside existing HangarOS checkout: $TARGET_DIR"
else
  if [[ -z "$INSTALL_DIR" ]]; then
    if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
      TARGET_DIR="$DEFAULT_INSTALL_DIR"
    elif [[ -r /dev/tty ]]; then
      printf "Install HangarOS into [%s]: " "$DEFAULT_INSTALL_DIR" >/dev/tty
      IFS= read -r USER_DIR </dev/tty || USER_DIR=""
      TARGET_DIR="${USER_DIR:-$DEFAULT_INSTALL_DIR}"
    else
      TARGET_DIR="$DEFAULT_INSTALL_DIR"
    fi
  else
    TARGET_DIR="$INSTALL_DIR"
  fi

  # Expand leading ~
  TARGET_DIR="${TARGET_DIR/#\~/$HOME}"

  if [[ -d "$TARGET_DIR/.git" ]]; then
    info "Existing HangarOS repo found at $TARGET_DIR — updating..."
    git -C "$TARGET_DIR" pull --ff-only
  elif [[ -e "$TARGET_DIR" && -n "$(ls -A "$TARGET_DIR" 2>/dev/null || true)" ]]; then
    error "Target directory '$TARGET_DIR' already exists and is not an empty or Git HangarOS folder."
  else
    info "Cloning HangarOS from $REPO_URL into $TARGET_DIR..."
    mkdir -p "$(dirname "$TARGET_DIR")"
    git clone "$REPO_URL" "$TARGET_DIR"
  fi
fi

chmod +x "$TARGET_DIR/setup.sh" "$TARGET_DIR/start.sh" "$TARGET_DIR/uninstall.sh" 2>/dev/null || true

info "Launching HangarOS configurator & setup..."
if [[ "$NON_INTERACTIVE" -eq 0 && ! -t 0 && -r /dev/tty ]]; then
  exec "$TARGET_DIR/setup.sh" ${FORWARD_ARGS[@]+"${FORWARD_ARGS[@]}"} </dev/tty
else
  exec "$TARGET_DIR/setup.sh" ${FORWARD_ARGS[@]+"${FORWARD_ARGS[@]}"}
fi
