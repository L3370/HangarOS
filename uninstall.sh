#!/usr/bin/env bash
set -euo pipefail

# HangarOS Uninstaller
# Removes LaunchAgent, HangarOS.app, logs, local .env, and build/dependency folders.
# Preserves your user vault (~/DroneCatalog) by default unless --purge-data is explicitly passed.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/drone-tracker/backend"
FRONTEND_DIR="$SCRIPT_DIR/drone-tracker/frontend"
ENV_FILE="$SCRIPT_DIR/.env"
LAUNCH_LABEL="com.hangaros.server"
LAUNCH_PLIST="$HOME/Library/LaunchAgents/${LAUNCH_LABEL}.plist"
LOG_DIR="$HOME/Library/Logs/HangarOS"
APP_BUNDLE="$HOME/Applications/HangarOS.app"

PURGE_DATA=0
ASSUME_YES=0

info()  { printf "\033[1;32m==>\033[0m %s\n" "$*"; }
warn()  { printf "\033[1;33m[!]\033[0m %s\n" "$*"; }
error() { printf "\033[1;31m[x]\033[0m %s\n" "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --purge-data) PURGE_DATA=1; shift ;;
    --yes|-y)     ASSUME_YES=1; shift ;;
    -h|--help)
      cat <<'EOF'
HangarOS Uninstaller

Usage: ./uninstall.sh [options]
  --purge-data   Also delete HANGAR_VAULT_DIR (default ~/DroneCatalog) — DESTRUCTIVE!
  --yes, -y      Skip confirmation prompts
EOF
      exit 0
      ;;
    *) error "Unknown option: $1" ;;
  esac
done

read_env_var() {
  local key="$1"
  local file="$2"
  [[ -f "$file" ]] || return 0
  local line
  line="$(grep -E "^${key}=" "$file" | tail -n 1 || true)"
  [[ -n "$line" ]] || return 0
  local val="${line#*=}"
  val="${val%\"}"
  val="${val#\"}"
  val="${val%\'}"
  val="${val#\'}"
  printf "%s" "$val"
}

VAULT_DIR="$(read_env_var HANGAR_VAULT_DIR "$ENV_FILE")"
VAULT_DIR="${VAULT_DIR:-~/DroneCatalog}"
RESOLVED_VAULT="${VAULT_DIR/#\~/$HOME}"
PORT="$(read_env_var HANGAR_PORT "$ENV_FILE")"
PORT="${PORT:-8000}"

info "Stopping HangarOS services..."
if [[ -f "$LAUNCH_PLIST" ]]; then
  launchctl bootout "gui/$(id -u)/$LAUNCH_LABEL" >/dev/null 2>&1 || true
  rm -f "$LAUNCH_PLIST"
  info "Removed LaunchAgent: $LAUNCH_PLIST"
fi

# Stop any running HangarOS uvicorn process on the configured port
PIDS="$(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true)"
for pid in $PIDS; do
  cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
  if [[ "$cmd" == *uvicorn* || "$cmd" == *app.main:app* ]]; then
    kill "$pid" 2>/dev/null || true
    info "Stopped HangarOS server process (PID $pid)"
  fi
done

if [[ -d "$APP_BUNDLE" ]]; then
  rm -rf "$APP_BUNDLE"
  info "Removed app shortcut: $APP_BUNDLE"
fi

if [[ -d "$LOG_DIR" ]]; then
  rm -rf "$LOG_DIR"
  info "Removed logs: $LOG_DIR"
fi

info "Cleaning installed dependencies & build artifacts..."
rm -rf "$BACKEND_DIR/.venv" "$FRONTEND_DIR/node_modules" "$FRONTEND_DIR/dist"
rm -f "$ENV_FILE"

if [[ "$PURGE_DATA" -eq 1 ]]; then
  if [[ -d "$RESOLVED_VAULT" ]]; then
    if [[ "$ASSUME_YES" -eq 0 ]]; then
      warn "This will PERMANENTLY DELETE your HangarOS vault (DB, photos, CAD/STL files): $RESOLVED_VAULT"
      printf "Type DELETE to confirm: "
      IFS= read -r confirm || confirm=""
      if [[ "$confirm" != "DELETE" ]]; then
        warn "Aborted vault deletion. Vault preserved at $RESOLVED_VAULT"
        exit 0
      fi
    fi
    rm -rf "$RESOLVED_VAULT"
    info "Purged user vault: $RESOLVED_VAULT"
  else
    info "Vault directory not found ($RESOLVED_VAULT); nothing to purge."
  fi
else
  info "Preserved user vault at $RESOLVED_VAULT (pass --purge-data to remove it)."
fi

info "HangarOS uninstall complete."
