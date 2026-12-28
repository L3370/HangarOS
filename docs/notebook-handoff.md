# Notebook Handoff: App Build - Drone Build Tracker

Exported summary for transferring HangarOS context into Google Antigravity.

## Core Decisions
- **Deployment shape:** Local Python backend (FastAPI) + browser UI so Python has native macOS filesystem access while supporting Safari/Chrome "Add to Dock" and single-server static hosting (`frontend/dist`).
- **Database:** SQLite (`hangar.db` inside `~/DroneCatalog`) via SQLModel, with `extra_specs` JSON on `drones` for iterative hardware additions before promoting columns.
- **Media:** Original uploads in `media/originals/`, auto-resized WebP thumbnails via Pillow in `media/thumbs/`.
- **CAD / 3D Print Vault:** Slugged part folders under `parts/{slug}/{dev,test,prod}/`, native macOS file picker (`osascript`) with copy-if-external behavior (`shutil.copy2`), and interactive 3D `.stl` previews.
- **Betaflight Parser:** Regex extraction of firmware version and Roll/Pitch/Yaw PID gains from pasted CLI `diff all` text, plus side-by-side snapshot comparison.

## Schema Snapshot (v0.1)
- `drones`: `id`, `name`, `status` (`Active`/`Bench`/`Retired`), `frame_model`, `motor_specs`, `thumbnail_rel_path`, `extra_specs`, `created_at`.
- `parts`: `id`, `slug`, `name`, `material`, `qual_status` (`dev`/`test`/`prod`), `thumbnail_rel_path`, `notes`.
- `drone_parts`: `drone_id`, `part_id`, `mount_notes`, `installed_at`.
- `bf_configs`: `id`, `drone_id`, `firmware_version`, `pid_data`, `raw_diff_text`, `flight_notes`, `created_at`.

## API Surface (v0.1)
- Drones: `GET /api/drones`, `POST /api/drones`, `DELETE /api/drones/{drone_id}`, `POST /api/drones/{drone_id}/thumbnail`
- Vault & macOS: `POST /api/system/pick-files`, `GET /api/parts`, `POST /api/parts`, `POST /api/parts/{part_id}/import-files`, `PATCH /api/parts/{part_id}/qualification`, `POST /api/drones/{drone_id}/parts/{part_id}`, `POST /api/parts/{part_id}/open-finder`, `POST /api/parts/{part_id}/open-slicer`
- Betaflight: `GET /api/drones/{drone_id}/bf-configs`, `POST /api/drones/{drone_id}/bf-configs`

## Known Caveats & v0.2+ Backlog
- Browser GitHub upload skips `.gitignore` and has file-count/size limits; use a staged copy without `node_modules` / `.venv` or push via Git/GitHub CLI.
- Next iterations discussed: editing drone specs, detaching parts from builds, deleting Vault parts/files, Alembic migrations, and Blackbox (`.bbl`) log support.