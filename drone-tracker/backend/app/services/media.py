import uuid
from pathlib import Path
from fastapi import UploadFile
from PIL import Image, ImageOps
from app.config import settings


async def save_image_with_thumbnail(upload: UploadFile) -> str:
    ext = Path(upload.filename or "photo.jpg").suffix.lower() or ".jpg"
    stem = uuid.uuid4().hex[:12]
    orig_path = settings.media_originals / f"{stem}{ext}"
    thumb_name = f"{stem}.webp"
    thumb_path = settings.media_thumbs / thumb_name

    raw_bytes = await upload.read()
    orig_path.write_bytes(raw_bytes)

    with Image.open(orig_path) as img:
        img = ImageOps.exif_transpose(img).convert("RGB")
        thumb = ImageOps.fit(img, (640, 400), method=Image.Resampling.LANCZOS)
        thumb.save(thumb_path, format="WEBP", quality=84)

    return f"/vault/thumbs/{thumb_name}"