from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlmodel import Session, SQLModel, create_engine, select

from app.config import settings
from app.models import BFConfig, BuildStatus, Drone, DronePartLink, Part, QualStatus
from app.services.betaflight import parse_betaflight_diff
from app.services.filesystem import (
    init_part_folders,
    list_part_files,
    open_in_slicer,
    pick_macos_files,
    reveal_in_finder,
    slugify,
    sync_files_into_part,
    transition_part_stage,
)
from app.services.media import save_image_with_thumbnail

settings.ensure_dirs()
engine = create_engine(settings.db_url, connect_args={"check_same_thread": False})


def get_session():
    with Session(engine) as session:
        yield session


@asynccontextmanager
async def lifespan(_: FastAPI):
    SQLModel.metadata.create_all(engine)
    yield


app = FastAPI(title="HangarOS API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        f"http://localhost:{settings.port}",
        f"http://127.0.0.1:{settings.port}",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve thumbnails and raw STL files directly to the browser
app.mount("/vault/thumbs", StaticFiles(directory=settings.media_thumbs), name="thumbs")
app.mount("/vault/parts", StaticFiles(directory=settings.parts_dir), name="parts")


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "version": app.version,
        "vault_dir": str(settings.vault_dir),
        "default_slicer": settings.default_slicer,
        "frontend_built": (settings.frontend_dist / "index.html").is_file(),
    }


# --- Request Schemas ---
class DroneCreate(BaseModel):
    name: str
    status: BuildStatus = BuildStatus.ACTIVE
    frame_model: str
    motor_specs: str
    extra_specs: dict = {}


class PartCreate(BaseModel):
    name: str
    material: str = "TPU 95A"
    qual_status: QualStatus = QualStatus.DEV
    notes: str | None = None
    source_files: list[str] = []

class PartFilesImport(BaseModel):
    source_files: list[str]


class PartQualUpdate(BaseModel):
    qual_status: QualStatus


class BFConfigCreate(BaseModel):
    firmware_version: str | None = None
    raw_diff_text: str = ""
    flight_notes: str = ""


# --- Drone Endpoints ---
@app.get("/api/drones")
def list_drones(session: Session = Depends(get_session)):
    drones = session.exec(select(Drone).order_by(Drone.created_at.desc())).all()
    return [
        {
            **d.model_dump(),
            "part_ids": [p.id for p in d.parts],
            "latest_fw": d.bf_configs[-1].firmware_version if d.bf_configs else None,
        }
        for d in drones
    ]


@app.post("/api/drones")
def create_drone(payload: DroneCreate, session: Session = Depends(get_session)):
    drone = Drone(**payload.model_dump())
    session.add(drone)
    session.commit()
    session.refresh(drone)
    return drone


@app.delete("/api/drones/{drone_id}")
def delete_drone(drone_id: int, session: Session = Depends(get_session)):
    drone = session.get(Drone, drone_id)
    if not drone:
        raise HTTPException(404, "Drone not found")
    session.delete(drone)
    session.commit()
    return {"deleted": drone_id}


@app.post("/api/drones/{drone_id}/thumbnail")
async def upload_drone_thumbnail(
    drone_id: int,
    file: UploadFile = File(...),
    session: Session = Depends(get_session),
):
    drone = session.get(Drone, drone_id)
    if not drone:
        raise HTTPException(404, "Drone not found")
    drone.thumbnail_rel_path = await save_image_with_thumbnail(file)
    session.add(drone)
    session.commit()
    session.refresh(drone)
    return drone


# --- Parts & macOS Vault Endpoints ---

@app.get("/api/parts")
def list_parts(session: Session = Depends(get_session)):
    parts = session.exec(select(Part)).all()
    return [
        {**p.model_dump(), **list_part_files(p.slug, p.qual_status)}
        for p in parts
    ]


@app.post("/api/system/pick-files")
def action_pick_files():
    paths = pick_macos_files()
    return {"paths": paths, "vault_parts_dir": str(settings.parts_dir)}


@app.post("/api/parts")
def create_part(payload: PartCreate, session: Session = Depends(get_session)):
    slug = slugify(payload.name)
    existing = session.exec(select(Part).where(Part.slug == slug)).first()
    if existing:
        raise HTTPException(400, f"A part with slug '{slug}' already exists")

    init_part_folders(slug, payload.qual_status)
    summary = sync_files_into_part(slug, payload.qual_status, payload.source_files)

    part_data = payload.model_dump(exclude={"source_files"})
    part = Part(slug=slug, **part_data)
    session.add(part)
    session.commit()
    session.refresh(part)
    return {
        **part.model_dump(),
        **list_part_files(part.slug, part.qual_status),
        "import_summary": summary,
    }

@app.post("/api/parts/{part_id}/import-files")
def import_part_files(
    part_id: int,
    payload: PartFilesImport,
    session: Session = Depends(get_session),
):
    part = session.get(Part, part_id)
    if not part:
        raise HTTPException(404, "Part not found")
    summary = sync_files_into_part(part.slug, part.qual_status, payload.source_files)
    return {
        **part.model_dump(),
        **list_part_files(part.slug, part.qual_status),
        "import_summary": summary,
    }


@app.patch("/api/parts/{part_id}/qualification")
def update_qualification(
    part_id: int,
    payload: PartQualUpdate,
    session: Session = Depends(get_session),
):
    part = session.get(Part, part_id)
    if not part:
        raise HTTPException(404, "Part not found")
    transition_part_stage(part.slug, part.qual_status, payload.qual_status)
    part.qual_status = payload.qual_status
    session.add(part)
    session.commit()
    session.refresh(part)
    return {**part.model_dump(), **list_part_files(part.slug, part.qual_status)}


@app.post("/api/drones/{drone_id}/parts/{part_id}")
def attach_part_to_drone(drone_id: int, part_id: int, session: Session = Depends(get_session)):
    link = session.get(DronePartLink, (drone_id, part_id))
    if not link:
        session.add(DronePartLink(drone_id=drone_id, part_id=part_id))
        session.commit()
    return {"linked": True}


@app.post("/api/parts/{part_id}/open-finder")
def action_open_finder(part_id: int, session: Session = Depends(get_session)):
    part = session.get(Part, part_id)
    if not part:
        raise HTTPException(404, "Part not found")
    folder = init_part_folders(part.slug, part.qual_status)
    reveal_in_finder(folder)
    return {"opened": str(folder)}


@app.post("/api/parts/{part_id}/open-slicer")
def action_open_slicer(part_id: int, filename: str | None = None, session: Session = Depends(get_session)):
    part = session.get(Part, part_id)
    if not part:
        raise HTTPException(404, "Part not found")
    try:
        opened_file = open_in_slicer(part.slug, part.qual_status, filename)
        return {"slicer": settings.default_slicer, "file": opened_file}
    except FileNotFoundError as err:
        raise HTTPException(400, str(err))


# --- Betaflight Tuning Log Endpoints ---
@app.get("/api/drones/{drone_id}/bf-configs")
def list_bf_configs(drone_id: int, session: Session = Depends(get_session)):
    stmt = select(BFConfig).where(BFConfig.drone_id == drone_id).order_by(BFConfig.created_at.desc())
    return session.exec(stmt).all()


@app.post("/api/drones/{drone_id}/bf-configs")
def create_bf_config(drone_id: int, payload: BFConfigCreate, session: Session = Depends(get_session)):
    parsed_fw, parsed_pids = parse_betaflight_diff(payload.raw_diff_text)
    config = BFConfig(
        drone_id=drone_id,
        firmware_version=payload.firmware_version or parsed_fw,
        pid_data=parsed_pids,
        raw_diff_text=payload.raw_diff_text,
        flight_notes=payload.flight_notes,
    )
    session.add(config)
    session.commit()
    session.refresh(config)
    return config


# --- Single-Server Production Frontend (frontend/dist) ---
if (settings.frontend_dist / "index.html").is_file():
    assets_dir = settings.frontend_dist / "assets"
    if assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="frontend-assets")

    dist_root = settings.frontend_dist.resolve()

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith(("api/", "vault/")) or full_path in ("api", "vault"):
            raise HTTPException(404, "Not found")
        if full_path:
            candidate = (dist_root / full_path).resolve()
            if candidate.is_file() and dist_root in candidate.parents:
                return FileResponse(candidate)
        return FileResponse(dist_root / "index.html")