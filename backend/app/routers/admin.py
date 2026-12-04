from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..deps import require_admin
from ..models import ApprovalStatus, BookingStatus, Role
from ..services import booking_service as booking_svc
from ..services import property_service as property_svc
from .properties import _escape_like, get_property_or_404, property_loader

router = APIRouter(prefix="/api/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("/stats", response_model=schemas.AdminStats)
def stats(db: Session = Depends(get_db)):
    def count(model, *conditions) -> int:
        return db.scalar(select(func.count()).select_from(model).where(*conditions)) or 0

    P, B, U = models.Property, models.Booking, models.User
    return schemas.AdminStats(
        total_students=count(U, U.role == Role.STUDENT.value),
        total_owners=count(U, U.role == Role.OWNER.value),
        total_properties=count(P),
        approved_properties=count(P, P.approval_status == ApprovalStatus.APPROVED.value),
        pending_properties=count(P, P.approval_status == ApprovalStatus.PENDING.value),
        rejected_properties=count(P, P.approval_status == ApprovalStatus.REJECTED.value),
        total_bookings=count(B),
        pending_bookings=count(B, B.status == BookingStatus.PENDING.value),
        approved_bookings=count(B, B.status == BookingStatus.APPROVED.value),
        rejected_bookings=count(B, B.status == BookingStatus.REJECTED.value),
        cancelled_bookings=count(B, B.status == BookingStatus.CANCELLED.value),
    )


# ---------- users ----------


@router.get("/users", response_model=schemas.Page[schemas.UserOut])
def list_users(
    role: schemas.RoleLiteral | None = None,
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    conditions = []
    if role:
        conditions.append(models.User.role == role)
    if q:
        like = f"%{_escape_like(q.strip())}%"
        conditions.append(
            or_(
                models.User.full_name.ilike(like, escape="\\"),
                models.User.email.ilike(like, escape="\\"),
            )
        )
    total = db.scalar(select(func.count()).select_from(models.User).where(*conditions)) or 0
    users = db.scalars(
        select(models.User)
        .where(*conditions)
        .order_by(models.User.created_at.desc(), models.User.id.desc())
        .limit(page_size)
        .offset((page - 1) * page_size)
    ).all()
    return schemas.Page[schemas.UserOut](
        items=[schemas.UserOut.model_validate(u) for u in users],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.patch("/users/{user_id}", response_model=schemas.UserOut)
def set_user_status(
    user_id: int,
    data: schemas.UserStatusUpdate,
    admin: models.User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    user = db.get(models.User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if user.id == admin.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You cannot suspend your own account")
    if user.role == Role.ADMIN.value:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Administrator accounts cannot be suspended here")
    user.is_active = data.is_active
    db.commit()
    db.refresh(user)
    return user


# ---------- properties ----------


@router.get("/properties", response_model=schemas.Page[schemas.PropertyCardOut])
def list_properties(
    approval_status: schemas.ApprovalStatusLiteral | None = None,
    q: str | None = Query(None, max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    conditions = []
    if approval_status:
        conditions.append(models.Property.approval_status == approval_status)
    if q:
        like = f"%{_escape_like(q.strip())}%"
        conditions.append(
            or_(
                models.Property.property_name.ilike(like, escape="\\"),
                models.Property.city.ilike(like, escape="\\"),
            )
        )
    total = db.scalar(select(func.count()).select_from(models.Property).where(*conditions)) or 0
    props = db.scalars(
        select(models.Property)
        .options(*property_loader())
        .where(*conditions)
        .order_by(models.Property.created_at.desc(), models.Property.id.desc())
        .limit(page_size)
        .offset((page - 1) * page_size)
    ).all()
    return schemas.Page[schemas.PropertyCardOut](
        items=[property_svc.to_card(p) for p in props], total=total, page=page, page_size=page_size
    )


@router.post("/properties/{property_id}/approve", response_model=schemas.PropertyDetailOut)
def approve_property(property_id: int, db: Session = Depends(get_db)):
    prop = get_property_or_404(db, property_id)
    prop.approval_status = ApprovalStatus.APPROVED.value
    prop.rejection_reason = None
    db.commit()
    return property_svc.to_detail(get_property_or_404(db, property_id))


@router.post("/properties/{property_id}/reject", response_model=schemas.PropertyDetailOut)
def reject_property(property_id: int, data: schemas.RejectIn, db: Session = Depends(get_db)):
    prop = get_property_or_404(db, property_id)
    prop.approval_status = ApprovalStatus.REJECTED.value
    prop.rejection_reason = data.reason
    db.commit()
    return property_svc.to_detail(get_property_or_404(db, property_id))


@router.delete("/properties/{property_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_property(property_id: int, db: Session = Depends(get_db)):
    """Remove an inappropriate or misleading listing, together with its bookings."""
    prop = get_property_or_404(db, property_id)
    db.delete(prop)
    db.commit()
    property_svc.delete_property_files(property_id)


# ---------- bookings ----------


@router.get("/bookings", response_model=schemas.Page[schemas.BookingOut])
def list_bookings(
    status_filter: schemas.BookingStatusLiteral | None = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    conditions = []
    if status_filter:
        conditions.append(models.Booking.status == status_filter)
    total = db.scalar(select(func.count()).select_from(models.Booking).where(*conditions)) or 0
    rows = (
        db.scalars(
            booking_svc.booking_query()
            .where(*conditions)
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
