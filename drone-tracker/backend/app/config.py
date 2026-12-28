from pathlib import Path
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    vault_dir: Path = Path.home() / "DroneCatalog"
    default_slicer: str = "OrcaSlicer"  # Change to "BambuStudio" or "PrusaSlicer"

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

    def ensure_dirs(self) -> None:
        for folder in (self.vault_dir, self.media_originals, self.media_thumbs, self.parts_dir):
            folder.mkdir(parents=True, exist_ok=True)


settings = Settings()