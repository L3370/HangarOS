#!/usr/bin/env bash
set -euo pipefail

# HangarOS Launcher
# Usage:
#   ./start.sh             Start single-server HangarOS on configured host:port & open browser
#   ./start.sh --no-open   Start single-server HangarOS without opening browser
#   ./start.sh --dev       Run FastAPI (--reload :8000) + Vite (:5173) together
#   ./start.sh --status    Show server & LaunchAgent status
#   ./start.sh --stop      Stop background LaunchAgent / server

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/drone-tracker/backend"
FRONTEND_DIR="$SCRIPT_DIR/drone-tracker/frontend"
ENV_FILE="$SCRIPT_DIR/.env"
LAUNCH_LABEL="com.hangaros.server"
LAUNCH_PLIST="$HOME/Library/LaunchAgents/${LAUNCH_LABEL}.plist"

MODE="prod"
OPEN_BROWSER=1

info()  { printf "\033[1;32m==>\033[0m %s\n" "$*"; }
warn()  { printf "\033[1;33m[!]\033[0m %s\n" "$*"; }
error() { printf "\033[1;31m[x]\033[0m %s\n" "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dev)     MODE="dev"; shift ;;
    --status)  MODE="status"; shift ;;
    --stop)    MODE="stop"; shift ;;
    --no-open) OPEN_BROWSER=0; shift ;;
    -h|--help)
      cat <<'EOF'
HangarOS Launcher

Usage: ./start.sh [option]
  (default)    Single-server mode serving built frontend/dist + API
  --no-open    Do not automatically open the browser
  --dev        Development mode (FastAPI --reload + Vite HMR on :5173)
  --status     Check whether HangarOS is running and healthy
  --stop       Stop background HangarOS service / server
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

export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
HOST="$(read_env_var HANGAR_HOST "$ENV_FILE")"
PORT="$(read_env_var HANGAR_PORT "$ENV_FILE")"
HOST="${HOST:-127.0.0.1}"
PORT="${PORT:-8000}"
APP_URL="http://${HOST}:${PORT}"
HEALTH_URL="${APP_URL}/api/health"

if [[ "$MODE" == "status" ]]; then
  if [[ -f "$LAUNCH_PLIST" ]] && launchctl print "gui/$(id -u)/$LAUNCH_LABEL" >/dev/null 2>&1; then
    info "LaunchAgent ($LAUNCH_LABEL): loaded"
  else
    warn "LaunchAgent ($LAUNCH_LABEL): not loaded"
  fi
  if resp="$(curl -fsS --max-time 2 "$HEALTH_URL" 2>/dev/null)"; then
    info "Server healthy at $APP_URL"
    printf "    %s\n" "$resp"
  else
    warn "Server is not responding at $APP_URL"
    exit 1
  fi
  exit 0
fi

if [[ "$MODE" == "stop" ]]; then
  if [[ -f "$LAUNCH_PLIST" ]]; then
    launchctl bootout "gui/$(id -u)/$LAUNCH_LABEL" >/dev/null 2>&1 || true
    info "Stopped LaunchAgent ($LAUNCH_LABEL)"
  fi
  PIDS="$(lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true)"
  if [[ -n "$PIDS" ]]; then
    # Only terminate uvicorn/python listeners on the HangarOS port
    for pid in $PIDS; do
      cmd="$(ps -p "$pid" -o command= 2>/dev/null || true)"
      if [[ "$cmd" == *uvicorn* || "$cmd" == *app.main:app* ]]; then
        kill "$pid" 2>/dev/null || true
        info "Stopped HangarOS process (PID $pid)"
      fi
    done
  fi
  exit 0
fi

if [[ ! -x "$BACKEND_DIR/.venv/bin/uvicorn" ]]; then
  error "Backend virtual environment not found. Run ./setup.sh first."
fi

if [[ "$MODE" == "dev" ]]; then
  info "Starting HangarOS in development mode..."
  info "Backend:  http://${HOST}:${PORT} (auto-reload)"
  info "Frontend: http://localhost:5173 (Vite HMR)"

  if curl -fsS --max-time 1 "$HEALTH_URL" >/dev/null 2>&1; then
    warn "A HangarOS server is already running on $APP_URL (run './start.sh --stop' first if you want reload mode)."
  fi

  BACKEND_PID=""
  FRONTEND_PID=""
  cleanup() {
    [[ -n "$FRONTEND_PID" ]] && kill "$FRONTEND_PID" 2>/dev/null || true
    [[ -n "$BACKEND_PID" ]] && kill "$BACKEND_PID" 2>/dev/null || true
  }
  trap cleanup EXIT INT TERM

  (
    cd "$BACKEND_DIR"
    exec .venv/bin/uvicorn app.main:app --reload --host "$HOST" --port "$PORT"
  ) &
  BACKEND_PID=$!

  (
    cd "$FRONTEND_DIR"
    exec npm run dev -- --host 127.0.0.1 --port 5173
  ) &
  FRONTEND_PID=$!

  if [[ "$OPEN_BROWSER" -eq 1 && "$(uname -s)" == "Darwin" ]]; then
    (
      sleep 2
      open "http://localhost:5173"
    ) &
  fi

  wait "$BACKEND_PID" "$FRONTEND_PID"
  exit 0
fi

# Production single-server mode
if curl -fsS --max-time 1 "$HEALTH_URL" >/dev/null 2>&1; then
  info "HangarOS is already running at $APP_URL"
  if [[ "$OPEN_BROWSER" -eq 1 && "$(uname -s)" == "Darwin" ]]; then
    open "$APP_URL"
  fi
  exit 0
fi

if [[ ! -f "$FRONTEND_DIR/dist/index.html" ]]; then
  info "Building frontend bundle (frontend/dist)..."
  (cd "$FRONTEND_DIR" && npm run build)
fi

info "Starting HangarOS single-server at $APP_URL (Ctrl+C to stop)..."

SERVER_PID=""
cleanup_prod() {
  [[ -n "$SERVER_PID" ]] && kill "$SERVER_PID" 2>/dev/null || true
}
trap cleanup_prod EXIT INT TERM

(
  cd "$BACKEND_DIR"
  exec .venv/bin/uvicorn app.main:app --host "$HOST" --port "$PORT"
) &
SERVER_PID=$!

for _ in $(seq 1 40); do
  if curl -fsS --max-time 1 "$HEALTH_URL" >/dev/null 2>&1; then
    info "HangarOS is live at $APP_URL"
    if [[ "$OPEN_BROWSER" -eq 1 && "$(uname -s)" == "Darwin" ]]; then
      open "$APP_URL"
    fi
    break
  fi
  sleep 0.25
done

wait "$SERVER_PID"
