from pathlib import Path
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]
ROOT_ENV_FILE = REPO_ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="HANGAR_",
        env_file=(ROOT_ENV_FILE, ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    vault_dir: Path = Path.home() / "DroneCatalog"
    default_slicer: str = "OrcaSlicer"  # e.g., OrcaSlicer, BambuStudio, PrusaSlicer
    host: str = "127.0.0.1"
    port: int = 8000

    @field_validator("vault_dir", mode="after")
    @classmethod
    def resolve_vault_dir(cls, value: Path) -> Path:
        return value.expanduser().resolve()

    @property
    def db_url(self) -> str:
        return f"sqlite:///{self.vault_dir / 'hangar.db'}"

    @property
    def media_originals(self) -> Path:
        return self.vault_dir / "media" / "originals"

    @property
    def media_thumbs(self) -> Path:
        return self.vault_dir / "media" / "thumbs"

    @property
    def parts_dir(self) -> Path:
        return self.vault_dir / "parts"

    @property
    def frontend_dist(self) -> Path:
        return REPO_ROOT / "drone-tracker" / "frontend" / "dist"

    def ensure_dirs(self) -> None:
        for folder in (
            self.vault_dir,
            self.media_originals,
            self.media_thumbs,
            self.parts_dir,
        ):
            folder.mkdir(parents=True, exist_ok=True)


settings = Settings()
