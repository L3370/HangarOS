#!/usr/bin/env bash
set -euo pipefail

# HangarOS Interactive Configurator & Setup
# Safe to re-run anytime to update dependencies, rebuild UI, or reconfigure .env / macOS integration.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/drone-tracker/backend"
FRONTEND_DIR="$SCRIPT_DIR/drone-tracker/frontend"
ENV_FILE="$SCRIPT_DIR/.env"
LAUNCH_LABEL="com.hangaros.server"
LAUNCH_PLIST="$HOME/Library/LaunchAgents/${LAUNCH_LABEL}.plist"
LOG_DIR="$HOME/Library/Logs/HangarOS"
APP_BUNDLE="$HOME/Applications/HangarOS.app"

NON_INTERACTIVE=0
CLI_VAULT=""
CLI_SLICER=""
CLI_HOST=""
CLI_PORT=""
CLI_SERVICE="" # "yes" | "no" | ""
CLI_APP=""     # "yes" | "no" | ""

info()  { printf "\033[1;32m==>\033[0m %s\n" "$*"; }
warn()  { printf "\033[1;33m[!]\033[0m %s\n" "$*"; }
error() { printf "\033[1;31m[x]\033[0m %s\n" "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --yes|-y) NON_INTERACTIVE=1; shift ;;
    --vault)  CLI_VAULT="$2"; shift 2 ;;
    --slicer) CLI_SLICER="$2"; shift 2 ;;
    --host)   CLI_HOST="$2"; shift 2 ;;
    --port)   CLI_PORT="$2"; shift 2 ;;
    --install-service) CLI_SERVICE="yes"; shift ;;
    --no-service)      CLI_SERVICE="no"; shift ;;
    --install-app)     CLI_APP="yes"; shift ;;
    --no-app)          CLI_APP="no"; shift ;;
    -h|--help)
      cat <<'EOF'
HangarOS Configurator & Setup

Usage: ./setup.sh [options]
  --yes, -y            Accept defaults / CLI flags without prompting
  --vault <path>       Set HANGAR_VAULT_DIR (default: ~/DroneCatalog)
  --slicer <name>      Set HANGAR_DEFAULT_SLICER (default: auto-detected or OrcaSlicer)
  --host <host>        Set HANGAR_HOST (default: 127.0.0.1)
  --port <port>        Set HANGAR_PORT (default: 8000)
  --install-service    Install & start macOS LaunchAgent (auto-start at login)
  --no-service         Do not install macOS LaunchAgent
  --install-app        Create ~/Applications/HangarOS.app launcher
  --no-app             Do not create ~/Applications/HangarOS.app
EOF
      exit 0
      ;;
    *) error "Unknown option: $1" ;;
  esac
done

# Safe .env loader (handles spaces & quotes without executing arbitrary shell code)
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

prompt_value() {
  local prompt="$1"
  local default_val="$2"
  if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
    printf "%s" "$default_val"
    return
  fi
  local reply=""
  printf "%s [%s]: " "$prompt" "$default_val" >/dev/tty
  IFS= read -r reply </dev/tty || reply=""
  printf "%s" "${reply:-$default_val}"
}

prompt_yes_no() {
  local prompt="$1"
  local default_ans="$2" # y or n
  if [[ "$NON_INTERACTIVE" -eq 1 ]]; then
    [[ "$default_ans" == "y" ]]
    return
  fi
  local hint="[Y/n]"
  [[ "$default_ans" == "n" ]] && hint="[y/N]"
  local reply=""
  printf "%s %s: " "$prompt" "$hint" >/dev/tty
  IFS= read -r reply </dev/tty || reply=""
  reply="${reply:-$default_ans}"
  [[ "$reply" =~ ^[Yy]$ ]]
}

detect_slicers() {
  local candidates=("OrcaSlicer" "BambuStudio" "PrusaSlicer" "UltiMaker Cura" "SuperSlicer")
  local found=()
  for app in "${candidates[@]}"; do
    if [[ -d "/Applications/${app}.app" || -d "$HOME/Applications/${app}.app" ]]; then
      found+=("$app")
    fi
  done
  if [[ ${#found[@]} -gt 0 ]]; then
    printf "%s\n" "${found[@]}"
  fi
}

ensure_tool() {
  local cmd="$1"
  local brew_pkg="$2"
  if command -v "$cmd" >/dev/null 2>&1; then
    return 0
  fi

  warn "'$cmd' is not installed."
  if command -v brew >/dev/null 2>&1; then
    if prompt_yes_no "Install '$brew_pkg' via Homebrew now?" "y"; then
      brew install "$brew_pkg"
      return 0
    fi
  elif [[ "$cmd" == "uv" ]]; then
    if prompt_yes_no "Install 'uv' via the official Astral installer now?" "y"; then
      curl -LsSf https://astral.sh/uv/install.sh | sh
      export PATH="$HOME/.local/bin:$PATH"
      return 0
    fi
  fi

  error "Missing required dependency '$cmd'. Please install it (e.g., 'brew install $brew_pkg') and re-run ./setup.sh."
}

printf "\n"
info "HangarOS Setup & Configurator"
printf "    Install directory: %s\n\n" "$SCRIPT_DIR"

# 1. Check prerequisites
info "Checking prerequisites (uv, node, npm)..."
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
ensure_tool "uv" "uv"
ensure_tool "node" "node"
ensure_tool "npm" "node"
printf "    uv:   %s\n" "$(uv --version)"
printf "    node: %s\n" "$(node --version)"
printf "    npm:  %s\n\n" "$(npm --version)"

# 2. Configure .env
EXISTING_VAULT="$(read_env_var HANGAR_VAULT_DIR "$ENV_FILE")"
EXISTING_SLICER="$(read_env_var HANGAR_DEFAULT_SLICER "$ENV_FILE")"
EXISTING_HOST="$(read_env_var HANGAR_HOST "$ENV_FILE")"
EXISTING_PORT="$(read_env_var HANGAR_PORT "$ENV_FILE")"

DETECTED_SLICERS=()
while IFS= read -r s; do
  [[ -n "$s" ]] && DETECTED_SLICERS+=("$s")
done < <(detect_slicers)

DEFAULT_VAULT="${EXISTING_VAULT:-~/DroneCatalog}"
if [[ -n "$EXISTING_SLICER" ]]; then
  DEFAULT_SLICER="$EXISTING_SLICER"
elif [[ ${#DETECTED_SLICERS[@]} -gt 0 ]]; then
  DEFAULT_SLICER="${DETECTED_SLICERS[0]}"
else
  DEFAULT_SLICER="OrcaSlicer"
fi
DEFAULT_HOST="${EXISTING_HOST:-127.0.0.1}"
DEFAULT_PORT="${EXISTING_PORT:-8000}"

info "Configuring HangarOS (.env)..."
if [[ ${#DETECTED_SLICERS[@]} -gt 0 ]]; then
  printf "    Detected macOS slicers: %s\n" "${DETECTED_SLICERS[*]}"
fi

VAULT_DIR="${CLI_VAULT:-$(prompt_value "Vault directory (DB, photos, CAD/STL files)" "$DEFAULT_VAULT")}"
DEFAULT_SLICER_CHOICE="${CLI_SLICER:-$(prompt_value "Default macOS 3D slicer app name" "$DEFAULT_SLICER")}"
HOST="${CLI_HOST:-$(prompt_value "Server bind host" "$DEFAULT_HOST")}"
PORT="${CLI_PORT:-$(prompt_value "Server port" "$DEFAULT_PORT")}"

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || (( PORT < 1024 || PORT > 65535 )); then
  error "Invalid port '$PORT'. Choose an integer between 1024 and 65535."
fi

cat > "$ENV_FILE" <<EOF
# HangarOS Configuration (generated by setup.sh)
HANGAR_VAULT_DIR="${VAULT_DIR}"
HANGAR_DEFAULT_SLICER="${DEFAULT_SLICER_CHOICE}"
HANGAR_HOST="${HOST}"
HANGAR_PORT=${PORT}
EOF

RESOLVED_VAULT="${VAULT_DIR/#\~/$HOME}"
mkdir -p "$RESOLVED_VAULT/parts" "$RESOLVED_VAULT/media/originals" "$RESOLVED_VAULT/media/thumbs"
info "Wrote $ENV_FILE and verified vault folders at $RESOLVED_VAULT"

# 3. Install backend dependencies via uv
info "Setting up Python backend virtual environment (uv sync)..."
(
  cd "$BACKEND_DIR"
  uv sync
)

# 4. Install frontend dependencies and build static bundle
info "Installing frontend packages and building production UI..."
(
  cd "$FRONTEND_DIR"
  if [[ -f package-lock.json ]]; then
    npm ci
  else
    npm install
  fi
  npm run build
)

# 5. Optional macOS LaunchAgent (background auto-start)
INSTALL_SERVICE=0
if [[ "$(uname -s)" == "Darwin" ]]; then
  if [[ "$CLI_SERVICE" == "yes" ]]; then
    INSTALL_SERVICE=1
  elif [[ "$CLI_SERVICE" == "no" ]]; then
    INSTALL_SERVICE=0
  elif prompt_yes_no "Install macOS background service (auto-start HangarOS at login)?" "y"; then
    INSTALL_SERVICE=1
  fi
fi

if [[ "$INSTALL_SERVICE" -eq 1 ]]; then
  info "Installing macOS LaunchAgent ($LAUNCH_LABEL)..."
  mkdir -p "$HOME/Library/LaunchAgents" "$LOG_DIR"

  cat > "$LAUNCH_PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LAUNCH_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${BACKEND_DIR}/.venv/bin/uvicorn</string>
    <string>app.main:app</string>
    <string>--host</string>
    <string>${HOST}</string>
    <string>--port</string>
    <string>${PORT}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${BACKEND_DIR}</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${LOG_DIR}/server.log</string>
  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/error.log</string>
</dict>
</plist>
EOF

  GUI_DOMAIN="gui/$(id -u)"
  launchctl bootout "$GUI_DOMAIN/$LAUNCH_LABEL" >/dev/null 2>&1 || true
  launchctl bootstrap "$GUI_DOMAIN" "$LAUNCH_PLIST"
  launchctl kickstart -k "$GUI_DOMAIN/$LAUNCH_LABEL" >/dev/null 2>&1 || true
fi

# 6. Optional ~/Applications/HangarOS.app launcher
INSTALL_APP=0
if [[ "$(uname -s)" == "Darwin" ]]; then
  if [[ "$CLI_APP" == "yes" ]]; then
    INSTALL_APP=1
  elif [[ "$CLI_APP" == "no" ]]; then
    INSTALL_APP=0
  elif prompt_yes_no "Create ~/Applications/HangarOS.app shortcut (for Spotlight & Dock)?" "y"; then
    INSTALL_APP=1
  fi
fi

if [[ "$INSTALL_APP" -eq 1 ]]; then
  info "Creating $APP_BUNDLE..."
  mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"

  cat > "$APP_BUNDLE/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>HangarOS</string>
  <key>CFBundleDisplayName</key>
  <string>HangarOS</string>
  <key>CFBundleIdentifier</key>
  <string>com.hangaros.launcher</string>
  <key>CFBundleVersion</key>
  <string>0.1.0</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundleExecutable</key>
  <string>HangarOS</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
EOF

  cat > "$APP_BUNDLE/Contents/MacOS/HangarOS" <<EOF
#!/usr/bin/env bash
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
REPO_DIR="${SCRIPT_DIR}"
URL="http://${HOST}:${PORT}"
HEALTH_URL="\${URL}/api/health"

if ! curl -fsS --max-time 1 "\$HEALTH_URL" >/dev/null 2>&1; then
  GUI_DOMAIN="gui/\$(id -u)"
  if [[ -f "\$HOME/Library/LaunchAgents/${LAUNCH_LABEL}.plist" ]]; then
    launchctl kickstart -k "\$GUI_DOMAIN/${LAUNCH_LABEL}" >/dev/null 2>&1 || \
      launchctl bootstrap "\$GUI_DOMAIN" "\$HOME/Library/LaunchAgents/${LAUNCH_LABEL}.plist" >/dev/null 2>&1 || true
  else
    mkdir -p "\$HOME/Library/Logs/HangarOS"
    nohup "\$REPO_DIR/drone-tracker/backend/.venv/bin/uvicorn" app.main:app \
      --app-dir "\$REPO_DIR/drone-tracker/backend" \
      --host "${HOST}" --port "${PORT}" \
      >>"\$HOME/Library/Logs/HangarOS/server.log" 2>>"\$HOME/Library/Logs/HangarOS/error.log" &
  fi

  for _ in \$(seq 1 40); do
    if curl -fsS --max-time 1 "\$HEALTH_URL" >/dev/null 2>&1; then
      break
    fi
    sleep 0.25
  done
fi

open "\$URL"
EOF
  chmod +x "$APP_BUNDLE/Contents/MacOS/HangarOS"
fi

# 7. Smoke-test verification
info "Verifying installation..."
[[ -f "$FRONTEND_DIR/dist/index.html" ]] || error "Frontend build missing at $FRONTEND_DIR/dist/index.html"
(
  cd "$BACKEND_DIR"
  .venv/bin/python -c "import app.main; print('    Backend import OK — vault:', app.main.settings.vault_dir)"
)

APP_URL="http://${HOST}:${PORT}"
if [[ "$INSTALL_SERVICE" -eq 1 ]]; then
  HEALTH_OK=0
  for _ in $(seq 1 30); do
    if curl -fsS --max-time 1 "${APP_URL}/api/health" >/dev/null 2>&1; then
      HEALTH_OK=1
      break
    fi
    sleep 0.25
  done
  if [[ "$HEALTH_OK" -eq 1 ]]; then
    info "Live server verified healthy at ${APP_URL}/api/health"
  else
    warn "LaunchAgent installed, but ${APP_URL}/api/health did not respond yet. Check $LOG_DIR/error.log"
  fi
fi

printf "\n"
info "HangarOS installation complete!"
printf "    Web App URL:  %s\n" "$APP_URL"
printf "    Vault Dir:    %s\n" "$RESOLVED_VAULT"
printf "    Slicer:       %s\n" "$DEFAULT_SLICER_CHOICE"
printf "    Start CLI:    %s/start.sh (or --dev for hot-reload)\n" "$SCRIPT_DIR"
printf "    Uninstall:    %s/uninstall.sh\n" "$SCRIPT_DIR"
if [[ "$INSTALL_APP" -eq 1 ]]; then
  printf "    macOS App:    %s (open from Spotlight or drag to Dock)\n" "$APP_BUNDLE"
fi
printf "\n"
