"""Property helpers: serialization, image storage and room updates."""
import shutil
import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from .. import models, schemas
from ..config import settings

# ---------- serialization ----------


def split_amenities(raw: str) -> list[str]:
    return [a.strip() for a in raw.split(",") if a.strip()]


def image_url(path: str) -> str:
    return f"/uploads/{path}"


def to_card(p: models.Property) -> schemas.PropertyCardOut:
    rooms = p.rooms
    total_available = sum(r.available_beds for r in rooms)
    return schemas.PropertyCardOut(
        id=p.id,
        property_name=p.property_name,
        property_type=p.property_type,
        locality=p.locality,
        city=p.city,
        food_available=p.food_available,
        starting_rent=min((r.rent for r in rooms), default=None),
        total_available_beds=total_available,
        is_available=total_available > 0,
        room_types=[r.room_type for r in rooms],
        cover_image=image_url(p.images[0].image_path) if p.images else None,
        owner_name=p.owner.full_name,
        approval_status=p.approval_status,
        rejection_reason=p.rejection_reason,
        created_at=p.created_at,
    )


def to_detail(p: models.Property) -> schemas.PropertyDetailOut:
    card = to_card(p)
    return schemas.PropertyDetailOut(
        **dict(card),  # raw field values (model_dump would pre-serialize created_at)
        description=p.description,
        address=p.address,
        amenities=split_amenities(p.amenities),
        contact_phone=p.contact_phone,
        rooms=[schemas.RoomOut.model_validate(r) for r in p.rooms],
        images=[schemas.ImageOut(id=i.id, url=image_url(i.image_path)) for i in p.images],
    )


# ---------- rooms ----------


def build_room(data: schemas.RoomIn) -> models.Room:
    return models.Room(
        room_type=data.room_type,
        rent=data.rent,
        total_beds=data.total_beds,
        available_beds=data.total_beds,
        facilities=data.facilities,
    )


def update_room(db: Session, room: models.Room, data: schemas.RoomIn) -> None:
    """Edit a room atomically.

    Occupied beds (total - available) are preserved, so the new total may never drop below
    the number of beds already held by approved bookings.
    """
    if data.room_type != room.room_type:
        clash = db.scalar(
            select(models.Room.id).where(
                models.Room.property_id == room.property_id,
                models.Room.room_type == data.room_type,
                models.Room.id != room.id,
            )
        )
        if clash:
            raise HTTPException(
                status.HTTP_409_CONFLICT, "This property already has a room of that type"
            )
    occupied = models.Room.total_beds - models.Room.available_beds
    result = db.execute(
        update(models.Room)
        .where(models.Room.id == room.id, occupied <= data.total_beds)
        .values(
            room_type=data.room_type,
            rent=data.rent,
            total_beds=data.total_beds,
            available_beds=data.total_beds - occupied,
            facilities=data.facilities,
        )
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Total beds cannot be lower than the beds already taken by approved bookings",
        )
    db.commit()


def active_booking_count(db: Session, *, room_id: int | None = None, property_id: int | None = None) -> int:
    stmt = select(models.Booking.id).where(
        models.Booking.status.in_(
            [models.BookingStatus.PENDING.value, models.BookingStatus.APPROVED.value]
        )
    )
    if room_id is not None:
        stmt = stmt.where(models.Booking.room_id == room_id)
    if property_id is not None:
        stmt = stmt.join(models.Room, models.Room.id == models.Booking.room_id).where(
            models.Room.property_id == property_id
        )
    return len(db.scalars(stmt).all())


# ---------- images ----------

_SIGNATURES = (
    (b"\xff\xd8\xff", "jpg"),
    (b"\x89PNG\r\n\x1a\n", "png"),
)


def detect_image_extension(content: bytes) -> str | None:
    for signature, ext in _SIGNATURES:
        if content.startswith(signature):
            return ext
    if content[:4] == b"RIFF" and content[8:12] == b"WEBP":
        return "webp"
    return None


async def save_images(db: Session, prop: models.Property, files: list[UploadFile]) -> list[models.PropertyImage]:
    if not files:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Choose at least one image to upload")
    if len(prop.images) + len(files) > settings.MAX_IMAGES_PER_PROPERTY:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"A property can have at most {settings.MAX_IMAGES_PER_PROPERTY} images",
        )

    validated: list[tuple[bytes, str]] = []
    for upload in files:
        content = await upload.read(settings.MAX_IMAGE_BYTES + 1)
        if len(content) > settings.MAX_IMAGE_BYTES:
            raise HTTPException(
                status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                f"{upload.filename or 'Image'} is larger than {settings.MAX_IMAGE_BYTES // (1024 * 1024)} MB",
            )
        ext = detect_image_extension(content)
        if ext is None:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                f"{upload.filename or 'File'} is not a valid JPG, PNG or WebP image",
            )
        validated.append((content, ext))

    folder = Path("properties") / str(prop.id)
    (settings.UPLOAD_DIR / folder).mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    created: list[models.PropertyImage] = []
    try:
        for content, ext in validated:
            relative = folder / f"{uuid.uuid4().hex}.{ext}"
            absolute = settings.UPLOAD_DIR / relative
            absolute.write_bytes(content)
            written.append(absolute)
            image = models.PropertyImage(property_id=prop.id, image_path=relative.as_posix())
            db.add(image)
            created.append(image)
        db.commit()
    except Exception:
        db.rollback()
        for path in written:
            path.unlink(missing_ok=True)
        raise
    return created


def delete_image_file(image_path: str) -> None:
    (settings.UPLOAD_DIR / image_path).unlink(missing_ok=True)


def delete_property_files(property_id: int) -> None:
    shutil.rmtree(settings.UPLOAD_DIR / "properties" / str(property_id), ignore_errors=True)
