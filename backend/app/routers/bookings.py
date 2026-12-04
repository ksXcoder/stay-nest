from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..deps import require_owner, require_student, require_student_or_owner
from ..services import booking_service as svc

router = APIRouter(prefix="/api/bookings", tags=["bookings"])


@router.post("", response_model=schemas.BookingOut, status_code=status.HTTP_201_CREATED)
def create_booking(
    data: schemas.BookingCreate,
    student: models.User = Depends(require_student),
    db: Session = Depends(get_db),
):
    booking = svc.create_booking(db, student, data)
    return svc.to_out(svc.load_booking(db, booking.id))


@router.get("/mine", response_model=schemas.Page[schemas.BookingOut])
def my_bookings(
    status_filter: schemas.BookingStatusLiteral | None = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    student: models.User = Depends(require_student),
    db: Session = Depends(get_db),
):
    conditions = [models.Booking.student_id == student.id]
    if status_filter:
        conditions.append(models.Booking.status == status_filter)
    total = db.scalar(select(func.count()).select_from(models.Booking).where(*conditions)) or 0
    rows = (
        db.scalars(
            svc.booking_query()
            .where(*conditions)
            .order_by(models.Booking.created_at.desc(), models.Booking.id.desc())
            .limit(page_size)
            .offset((page - 1) * page_size)
        )
        .unique()
        .all()
    )
    return schemas.Page[schemas.BookingOut](
        items=[svc.to_out(b) for b in rows], total=total, page=page, page_size=page_size
    )


@router.post("/{booking_id}/approve", response_model=schemas.BookingOut)
def approve(
    booking_id: int, owner: models.User = Depends(require_owner), db: Session = Depends(get_db)
):
    return svc.to_out(svc.approve_booking(db, owner, booking_id))


@router.post("/{booking_id}/reject", response_model=schemas.BookingOut)
def reject(
    booking_id: int, owner: models.User = Depends(require_owner), db: Session = Depends(get_db)
):
    return svc.to_out(svc.reject_booking(db, owner, booking_id))


@router.post("/{booking_id}/cancel", response_model=schemas.BookingOut)
def cancel(
    booking_id: int,
    user: models.User = Depends(require_student_or_owner),
    db: Session = Depends(get_db),
):
    return svc.to_out(svc.cancel_booking(db, user, booking_id))
