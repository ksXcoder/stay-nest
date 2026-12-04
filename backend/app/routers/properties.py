from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, selectinload

from .. import models, schemas
from ..database import get_db
from ..deps import get_optional_user, require_owner
from ..models import ApprovalStatus
from ..services import property_service as svc

router = APIRouter(prefix="/api/properties", tags=["properties"])

APPROVED = ApprovalStatus.APPROVED.value


def property_loader():
    return [
        selectinload(models.Property.rooms),
        selectinload(models.Property.images),
        selectinload(models.Property.owner),
    ]


def get_property_or_404(db: Session, property_id: int) -> models.Property:
    prop = db.scalars(
        select(models.Property)
        .options(*property_loader())
        .where(models.Property.id == property_id)
    ).first()
    if prop is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    return prop


def get_owned_property(db: Session, owner: models.User, property_id: int) -> models.Property:
    prop = get_property_or_404(db, property_id)
    if prop.owner_id != owner.id:
        # Same response as "missing": do not reveal other owners' listings.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    return prop


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("", response_model=schemas.Page[schemas.PropertyCardOut])
def list_properties(
    q: str | None = Query(None, max_length=100, description="Search name, locality, city or address"),
    city: str | None = Query(None, max_length=80),
    property_type: schemas.PropertyTypeLiteral | None = None,
    min_rent: int | None = Query(None, ge=0),
    max_rent: int | None = Query(None, ge=0),
    food_available: bool | None = None,
    room_type: schemas.RoomTypeLiteral | None = None,
    available_only: bool = False,
    sort: str = Query("newest", pattern="^(newest|price_asc|price_desc)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(12, ge=1, le=50),
    db: Session = Depends(get_db),
):
    """Public search. Only approved properties are ever returned."""
    if min_rent is not None and max_rent is not None and min_rent > max_rent:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Minimum rent cannot exceed maximum rent")

    conditions = [models.Property.approval_status == APPROVED]
    if q:
        like = f"%{_escape_like(q.strip())}%"
        conditions.append(
            or_(
                models.Property.property_name.ilike(like, escape="\\"),
                models.Property.locality.ilike(like, escape="\\"),
                models.Property.city.ilike(like, escape="\\"),
                models.Property.address.ilike(like, escape="\\"),
            )
        )
    if city:
        conditions.append(func.lower(models.Property.city) == city.strip().lower())
    if property_type:
        conditions.append(models.Property.property_type == property_type)
    if food_available is not None:
        conditions.append(models.Property.food_available == food_available)

    # Rent, room type and availability must all hold for the *same* room.
    room_conditions = []
    if room_type:
        room_conditions.append(models.Room.room_type == room_type)
    if min_rent is not None:
        room_conditions.append(models.Room.rent >= min_rent)
    if max_rent is not None:
        room_conditions.append(models.Room.rent <= max_rent)
    if available_only:
        room_conditions.append(models.Room.available_beds > 0)
    if room_conditions:
        conditions.append(models.Property.rooms.any(and_(*room_conditions)))

    total = db.scalar(select(func.count()).select_from(models.Property).where(*conditions)) or 0

    stmt = select(models.Property).options(*property_loader()).where(*conditions)
    if sort == "newest":
        stmt = stmt.order_by(models.Property.created_at.desc(), models.Property.id.desc())
    else:
        min_rent_sq = (
            select(func.min(models.Room.rent))
            .where(models.Room.property_id == models.Property.id)
            .correlate(models.Property)
            .scalar_subquery()
        )
        order = min_rent_sq.asc() if sort == "price_asc" else min_rent_sq.desc()
        stmt = stmt.order_by(order, models.Property.id.desc())
    stmt = stmt.limit(page_size).offset((page - 1) * page_size)

    items = [svc.to_card(p) for p in db.scalars(stmt).all()]
    return schemas.Page[schemas.PropertyCardOut](items=items, total=total, page=page, page_size=page_size)


@router.get("/cities", response_model=list[str])
def list_cities(db: Session = Depends(get_db)):
    rows = db.scalars(
        select(models.Property.city)
        .where(models.Property.approval_status == APPROVED)
        .distinct()
        .order_by(models.Property.city)
    ).all()
    seen: dict[str, str] = {}
    for city in rows:
        seen.setdefault(city.lower(), city)
    return sorted(seen.values(), key=str.lower)


@router.get("/{property_id}", response_model=schemas.PropertyDetailOut)
def get_property(
    property_id: int,
    db: Session = Depends(get_db),
    user: models.User | None = Depends(get_optional_user),
):
    prop = get_property_or_404(db, property_id)
    if prop.approval_status != APPROVED:
        can_view = user is not None and (
            user.role == models.Role.ADMIN.value or prop.owner_id == user.id
        )
        if not can_view:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    return svc.to_detail(prop)


@router.post("", response_model=schemas.PropertyDetailOut, status_code=status.HTTP_201_CREATED)
def create_property(
    data: schemas.PropertyCreate,
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    prop = models.Property(
        owner_id=owner.id,
        property_name=data.property_name,
        property_type=data.property_type,
        description=data.description,
        address=data.address,
        locality=data.locality,
        city=data.city,
        food_available=data.food_available,
        contact_phone=data.contact_phone,
        amenities=",".join(data.amenities),
        approval_status=ApprovalStatus.PENDING.value,
        rooms=[svc.build_room(r) for r in data.rooms],
    )
    db.add(prop)
    db.commit()
    return svc.to_detail(get_property_or_404(db, prop.id))


@router.put("/{property_id}", response_model=schemas.PropertyDetailOut)
def update_property(
    property_id: int,
    data: schemas.PropertyUpdate,
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    prop = get_owned_property(db, owner, property_id)
    prop.property_name = data.property_name
    prop.property_type = data.property_type
    prop.description = data.description
    prop.address = data.address
    prop.locality = data.locality
    prop.city = data.city
    prop.food_available = data.food_available
    prop.contact_phone = data.contact_phone
    prop.amenities = ",".join(data.amenities)
    if prop.approval_status == ApprovalStatus.REJECTED.value:
        # Editing a rejected listing resubmits it for review.
        prop.approval_status = ApprovalStatus.PENDING.value
        prop.rejection_reason = None
    db.commit()
    return svc.to_detail(get_property_or_404(db, property_id))


@router.delete("/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_property(
    property_id: int,
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    prop = get_owned_property(db, owner, property_id)
    if svc.active_booking_count(db, property_id=prop.id):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This property has pending or approved bookings. Reject or cancel them before deleting it.",
        )
    db.delete(prop)
    db.commit()
    svc.delete_property_files(property_id)


# ---------- images ----------


@router.post(
    "/{property_id}/images", response_model=list[schemas.ImageOut], status_code=status.HTTP_201_CREATED
)
async def upload_images(
    property_id: int,
    files: list[UploadFile] = File(...),
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    prop = get_owned_property(db, owner, property_id)
    created = await svc.save_images(db, prop, files)
    return [schemas.ImageOut(id=i.id, url=svc.image_url(i.image_path)) for i in created]


@router.delete("/{property_id}/images/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_image(
    property_id: int,
    image_id: int,
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    prop = get_owned_property(db, owner, property_id)
    image = next((i for i in prop.images if i.id == image_id), None)
    if image is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found")
    path = image.image_path
    db.delete(image)
    db.commit()
    svc.delete_image_file(path)


# ---------- rooms ----------


@router.post(
    "/{property_id}/rooms", response_model=schemas.RoomOut, status_code=status.HTTP_201_CREATED
)
def add_room(
    property_id: int,
    data: schemas.RoomIn,
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    prop = get_owned_property(db, owner, property_id)
    if any(r.room_type == data.room_type for r in prop.rooms):
        raise HTTPException(status.HTTP_409_CONFLICT, "This property already has a room of that type")
    if len(prop.rooms) >= 10:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "A property can have at most 10 room types")
    room = svc.build_room(data)
    room.property_id = prop.id
    db.add(room)
    db.commit()
    db.refresh(room)
    return room
