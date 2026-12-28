# AGENTS.md — HangarOS

## Project Overview
HangarOS (`v0.1.0`) is a local-first drone build tracker, CAD/3D-print qualification vault, and Betaflight PID snapshot logger built for macOS (Apple Silicon).

## Stack & Runtime
- **Backend:** Python 3.12+ (`uv`), FastAPI, SQLModel, SQLite, Alembic, Pillow, Pydantic Settings.
- **Frontend:** React + TypeScript + Vite, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React, Three.js / React Three Fiber (`STLLoader`).
- **Config & Launcher:** Root `.env` (from `.env.example`), `setup.sh`, `start.sh` (single-server on `:8000` serving `frontend/dist`, or `--dev` for FastAPI `:8000` + Vite `:5173`), `publish_github.sh`.

## Non-Negotiable Architecture Rules
- **Data/Code Separation:** Keep user data in `HANGAR_VAULT_DIR` (default `~/DroneCatalog`), outside Git. Never commit `.env`, `backend/.venv/`, `frontend/node_modules/`, `frontend/dist/`, or `*.db`.
- **Qualification Folder Sync:** Part qualification states (`dev`, `test`, `prod`) map to `~/DroneCatalog/parts/{slug}/{dev|test|prod}/`. Changing qualification in the UI/API must keep files moved/synced on disk.
- **macOS Native Actions:** Finder reveal (`open`) and slicer launch (`open -a <HANGAR_DEFAULT_SLICER>`) live in `backend/app/services/filesystem.py`.
- **Append-Only Tuning History:** Betaflight `diff all` imports create new `bf_configs` snapshots rather than overwriting prior records.

## Guardrails (Require Human Review)
- Database schema changes and Alembic migrations.
- Changes to `.env.example`, `setup.sh`, `start.sh`, or `publish_github.sh`.
- Destructive filesystem operations (deleting parts, moving/removing CAD/STL files).

## Reference Context
See `docs/notebook-handoff.md` for exported design decisions, schema summary, and v0.2+ backlog.