from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional
from sqlalchemy import Column, JSON
from sqlmodel import Field, Relationship, SQLModel


class BuildStatus(str, Enum):
    ACTIVE = "Active"
    BENCH = "Bench"
    RETIRED = "Retired"


class QualStatus(str, Enum):
    DEV = "dev"
    TEST = "test"
    PROD = "prod"


class DronePartLink(SQLModel, table=True):
    __tablename__ = "drone_parts"
    drone_id: int = Field(foreign_key="drones.id", primary_key=True)
    part_id: int = Field(foreign_key="parts.id", primary_key=True)
    mount_notes: Optional[str] = None
    installed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class Drone(SQLModel, table=True):
    __tablename__ = "drones"
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(index=True)
    status: BuildStatus = Field(default=BuildStatus.ACTIVE)
    frame_model: str
    motor_specs: str
    thumbnail_rel_path: Optional[str] = None
    # Flexible JSON column for v0.2+ additions (FC, ESC, VTX, RX, dry_weight_g)
    extra_specs: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    parts: list["Part"] = Relationship(back_populates="drones", link_model=DronePartLink)
    bf_configs: list["BFConfig"] = Relationship(
        back_populates="drone",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class Part(SQLModel, table=True):
    __tablename__ = "parts"
    id: Optional[int] = Field(default=None, primary_key=True)
    slug: str = Field(unique=True, index=True)  # Maps to ~/DroneCatalog/parts/{slug}/
    name: str
    material: str = "TPU 95A"
    qual_status: QualStatus = Field(default=QualStatus.DEV)
    thumbnail_rel_path: Optional[str] = None
    notes: Optional[str] = None

    drones: list[Drone] = Relationship(back_populates="parts", link_model=DronePartLink)


class BFConfig(SQLModel, table=True):
    __tablename__ = "bf_configs"
    id: Optional[int] = Field(default=None, primary_key=True)
    drone_id: int = Field(foreign_key="drones.id", index=True)
    firmware_version: str
    pid_data: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    raw_diff_text: str = ""
    flight_notes: str = ""
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    drone: Optional[Drone] = Relationship(back_populates="bf_configs")