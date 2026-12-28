# HangarOS

Local-first drone build tracker, CAD/3D-print qualification vault, and Betaflight PID snapshot logger for macOS (Apple Silicon).

## One-Stop Installer (macOS)

Install directly from GitHub into `~/HangarOS` (configurable):

```bash
curl -fsSL https://raw.githubusercontent.com/L3370/HangarOS/main/install.sh | bash
```

Or from a local clone:

```bash
git clone https://github.com/L3370/HangarOS.git
cd HangarOS
./setup.sh
```

The interactive configurator will:
1. Check (and optionally install via Homebrew) `uv`, `node`, and `npm`.
2. Generate root `.env` (vault directory, auto-detected macOS 3D slicer, host, and port).
3. Create `drone-tracker/backend/.venv` via `uv sync` and build `drone-tracker/frontend/dist`.
4. Optionally install a macOS `LaunchAgent` (`com.hangaros.server`) for login auto-start and a `~/Applications/HangarOS.app` launcher for Spotlight/Dock.

## Daily Usage

```bash
./start.sh             # Start single-server HangarOS on http://127.0.0.1:8000 & open browser
./start.sh --dev       # Run FastAPI (--reload :8000) + Vite HMR (:5173)
./start.sh --status    # Check LaunchAgent and /api/health
./start.sh --stop      # Stop background HangarOS service/server
./setup.sh             # Re-run configurator or update dependencies/UI
./uninstall.sh         # Remove service, app shortcut, .env, and build artifacts (preserves ~/DroneCatalog)
```

Pass `--purge-data` to `./uninstall.sh` only if you also want to permanently delete your vault (`~/DroneCatalog`).

## Configuration (`.env`)

See [.env.example](.env.example):
- `HANGAR_VAULT_DIR` — Local vault for `hangar.db`, thumbnails, and CAD/STL files (default: `~/DroneCatalog`, outside Git).
- `HANGAR_DEFAULT_SLICER` — macOS slicer app name used for one-click slicing (default: `OrcaSlicer`).
- `HANGAR_HOST` / `HANGAR_PORT` — Server bind address (default: `127.0.0.1:8000`).
