from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..deps import require_owner
from ..models import ApprovalStatus, BookingStatus
from ..services import booking_service as booking_svc
from ..services import property_service as property_svc
from .properties import property_loader

router = APIRouter(prefix="/api/owner", tags=["owner"])


@router.get("/properties", response_model=list[schemas.PropertyCardOut])
def my_properties(owner: models.User = Depends(require_owner), db: Session = Depends(get_db)):
    props = db.scalars(
        select(models.Property)
        .options(*property_loader())
        .where(models.Property.owner_id == owner.id)
        .order_by(models.Property.created_at.desc(), models.Property.id.desc())
    ).all()
    return [property_svc.to_card(p) for p in props]


@router.get("/stats", response_model=schemas.OwnerStats)
def my_stats(owner: models.User = Depends(require_owner), db: Session = Depends(get_db)):
    def count_props(status: str | None = None) -> int:
        stmt = select(func.count()).select_from(models.Property).where(
            models.Property.owner_id == owner.id
        )
        if status:
            stmt = stmt.where(models.Property.approval_status == status)
        return db.scalar(stmt) or 0

    def count_bookings(status: str | None = None) -> int:
        stmt = (
            select(func.count())
            .select_from(models.Booking)
            .join(models.Room, models.Room.id == models.Booking.room_id)
            .join(models.Property, models.Property.id == models.Room.property_id)
            .where(models.Property.owner_id == owner.id)
        )
        if status:
            stmt = stmt.where(models.Booking.status == status)
        return db.scalar(stmt) or 0

    return schemas.OwnerStats(
        total_properties=count_props(),
        approved_properties=count_props(ApprovalStatus.APPROVED.value),
        pending_properties=count_props(ApprovalStatus.PENDING.value),
        rejected_properties=count_props(ApprovalStatus.REJECTED.value),
        total_bookings=count_bookings(),
        pending_bookings=count_bookings(BookingStatus.PENDING.value),
        approved_bookings=count_bookings(BookingStatus.APPROVED.value),
    )


@router.get("/bookings", response_model=schemas.Page[schemas.BookingOut])
def owner_bookings(
    status_filter: schemas.BookingStatusLiteral | None = Query(None, alias="status"),
    property_id: int | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    conditions = [models.Property.owner_id == owner.id]
    if status_filter:
        conditions.append(models.Booking.status == status_filter)
    if property_id is not None:
        conditions.append(models.Property.id == property_id)

    base = (
        select(models.Booking.id)
        .join(models.Room, models.Room.id == models.Booking.room_id)
        .join(models.Property, models.Property.id == models.Room.property_id)
        .where(*conditions)
    )
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = (
        db.scalars(
            booking_svc.booking_query()
            .where(models.Booking.id.in_(base))
            .order_by(models.Booking.created_at.desc(), models.Booking.id.desc())
            .limit(page_size)
            .offset((page - 1) * page_size)
        )
        .unique()
        .all()
    )
    return schemas.Page[schemas.BookingOut](
        items=[booking_svc.to_out(b) for b in rows], total=total, page=page, page_size=page_size
    )
