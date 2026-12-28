import re
import shutil
import subprocess
from pathlib import Path
from app.config import settings
from app.models import QualStatus

CAD_EXTENSIONS = {".stl", ".3mf", ".step", ".stp", ".f3d", ".scad"}
SLICER_EXTENSIONS = {".stl", ".3mf", ".step", ".stp"}


def slugify(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def init_part_folders(slug: str, status: QualStatus) -> Path:
    base = settings.parts_dir / slug
    for stage in QualStatus:
        (base / stage.value).mkdir(parents=True, exist_ok=True)
    return base / status.value


def list_part_files(slug: str, status: QualStatus) -> dict[str, list[str] | str]:
    active_dir = init_part_folders(slug, status)
    files = sorted(
        f.name
        for f in active_dir.iterdir()
        if f.is_file() and f.suffix.lower() in CAD_EXTENSIONS
    )
    stl_previews = [
        f"/vault/parts/{slug}/{status.value}/{name}"
        for name in files
        if name.lower().endswith(".stl")
    ]
    return {"files": files, "stl_urls": stl_previews, "folder": str(active_dir)}


def pick_macos_files() -> list[str]:
    """Opens a native macOS Finder file dialog and returns selected POSIX file paths."""
    applescript = """
    try
        tell application "System Events"
            activate
            set chosenFiles to choose file with prompt "Select CAD / 3D Print file(s):" with multiple selections allowed
        end tell
        if class of chosenFiles is not list then
            set chosenFiles to {chosenFiles}
        end if
        set posixList to ""
        repeat with f in chosenFiles
            set posixList to posixList & (POSIX path of f) & linefeed
        end repeat
        return posixList
    on error number -128
        return ""
    end try
    """
    result = subprocess.run(
        ["osascript", "-e", applescript],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0 or not result.stdout.strip():
        return []
    return [line.strip() for line in result.stdout.splitlines() if line.strip()]


def sync_files_into_part(
    slug: str,
    status: QualStatus,
    source_paths: list[str],
) -> dict[str, list[str]]:
    """
    Checks each selected file path. If it lives outside the part's active stage
    directory, copies it into ~/DroneCatalog/parts/{slug}/{status}/.
    """
    target_dir = init_part_folders(slug, status).resolve()
    copied: list[str] = []
    kept_in_place: list[str] = []

    for raw_path in source_paths:
        src = Path(raw_path).expanduser().resolve()
        if not src.is_file():
            continue

        if src.parent == target_dir:
            kept_in_place.append(src.name)
        else:
            dest = target_dir / src.name
            shutil.copy2(src, dest)
            copied.append(src.name)

    return {"copied": copied, "kept_in_place": kept_in_place}


def transition_part_stage(
    slug: str, old_status: QualStatus, new_status: QualStatus
) -> Path:
    """Moves files from old qualification subfolder to new qualification subfolder."""
    src_dir = init_part_folders(slug, old_status)
    dst_dir = init_part_folders(slug, new_status)
    if src_dir == dst_dir:
        return dst_dir

    for item in src_dir.iterdir():
        if item.is_file() and not item.name.startswith("."):
            shutil.move(str(item), str(dst_dir / item.name))
    return dst_dir


def reveal_in_finder(target_path: Path) -> None:
    subprocess.Popen(["open", str(target_path)])


def open_in_slicer(slug: str, status: QualStatus, filename: str | None = None) -> str:
    folder = init_part_folders(slug, status)
    target: Path | None = None
    if filename:
        candidate = folder / filename
        if candidate.exists():
            target = candidate
    if target is None:
        matches = sorted(
            f for f in folder.iterdir() if f.suffix.lower() in SLICER_EXTENSIONS
        )
        if not matches:
            raise FileNotFoundError(f"No STL/3MF/STEP files found in {folder}")
        target = matches[0]

    subprocess.Popen(["open", "-a", settings.default_slicer, str(target)])
    return target.name