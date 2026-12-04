"""Booking workflow. Every bed-count change happens inside one DB transaction using
conditional UPDATE statements, so concurrent requests can never overbook a room."""
from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session, joinedload

from .. import models, schemas
from ..models import BookingStatus, Role

PENDING = BookingStatus.PENDING.value
APPROVED = BookingStatus.APPROVED.value
REJECTED = BookingStatus.REJECTED.value
CANCELLED = BookingStatus.CANCELLED.value


def booking_query():
    return select(models.Booking).options(
        joinedload(models.Booking.student),
        joinedload(models.Booking.room).joinedload(models.Room.property),
    )


def to_out(b: models.Booking) -> schemas.BookingOut:
    room = b.room
    prop = room.property
    return schemas.BookingOut(
        id=b.id,
        status=b.status,
        move_in_date=b.move_in_date,
        occupants=b.occupants,
        message=b.message,
        created_at=b.created_at,
        updated_at=b.updated_at,
        student_id=b.student_id,
        student_name=b.student.full_name,
        student_email=b.student.email,
        student_phone=b.student.phone,
        property_id=prop.id,
        property_name=prop.property_name,
        city=prop.city,
        contact_phone=prop.contact_phone,
        room_id=room.id,
        room_type=room.room_type,
        rent=room.rent,
    )


def load_booking(db: Session, booking_id: int) -> models.Booking:
    booking = db.scalars(
        booking_query().where(models.Booking.id == booking_id)
    ).unique().first()
    if booking is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    return booking


def _owned_booking(db: Session, owner: models.User, booking_id: int) -> models.Booking:
    booking = load_booking(db, booking_id)
    if booking.room.property.owner_id != owner.id:
        # Same answer as "missing" so other owners' bookings are not revealed.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")
    return booking


def _conflict(db: Session, message: str) -> HTTPException:
    db.rollback()
    return HTTPException(status.HTTP_409_CONFLICT, message)


def create_booking(db: Session, student: models.User, data: schemas.BookingCreate) -> models.Booking:
    room = db.get(models.Room, data.room_id)
    if room is None or room.property.approval_status != models.ApprovalStatus.APPROVED.value:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Room not found")
    if room.available_beds == 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "No beds are currently available in this room")
    if data.occupants > room.available_beds:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Only {room.available_beds} bed(s) are available in this room",
        )
    duplicate = db.scalar(
        select(models.Booking.id).where(
            models.Booking.student_id == student.id,
            models.Booking.room_id == room.id,
            models.Booking.status == PENDING,
        )
    )
    if duplicate:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "You already have a pending request for this room. Cancel it first to submit a new one.",
        )
    booking = models.Booking(
        student_id=student.id,
        room_id=room.id,
        move_in_date=data.move_in_date,
        occupants=data.occupants,
        message=data.message,
        status=PENDING,
    )
    db.add(booking)
    db.commit()
    return booking


def approve_booking(db: Session, owner: models.User, booking_id: int) -> models.Booking:
    booking = _owned_booking(db, owner, booking_id)
    if booking.status != PENDING:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"Only pending requests can be approved (this one is {booking.status})"
        )
    beds, room_id, pk = booking.occupants, booking.room_id, booking.id
    try:
        # 1) claim the beds; fails (0 rows) if they are no longer free
        claimed = db.execute(
            update(models.Room)
            .where(models.Room.id == room_id, models.Room.available_beds >= beds)
            .values(available_beds=models.Room.available_beds - beds)
            .execution_options(synchronize_session=False)
        )
        if claimed.rowcount != 1:
            raise _conflict(db, "Not enough free beds in this room to approve this request")
        # 2) flip the status, only if nobody else handled it in the meantime
        flipped = db.execute(
            update(models.Booking)
            .where(models.Booking.id == pk, models.Booking.status == PENDING)
            .values(status=APPROVED, updated_at=models.utcnow())
            .execution_options(synchronize_session=False)
        )
        if flipped.rowcount != 1:
            raise _conflict(db, "This request has already been handled")
        db.commit()
    except HTTPException:
        raise
    except Exception:
        db.rollback()
        raise
    return load_booking(db, pk)


def reject_booking(db: Session, owner: models.User, booking_id: int) -> models.Booking:
    booking = _owned_booking(db, owner, booking_id)
    if booking.status != PENDING:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"Only pending requests can be rejected (this one is {booking.status})"
        )
    pk = booking.id
    flipped = db.execute(
        update(models.Booking)
        .where(models.Booking.id == pk, models.Booking.status == PENDING)
        .values(status=REJECTED, updated_at=models.utcnow())
        .execution_options(synchronize_session=False)
    )
    if flipped.rowcount != 1:
        raise _conflict(db, "This request has already been handled")
    db.commit()
    return load_booking(db, pk)


def cancel_booking(db: Session, user: models.User, booking_id: int) -> models.Booking:
    """Students cancel their own pending/approved bookings; owners cancel approved ones.
    Cancelling an approved booking gives its beds back to the room."""
    booking = load_booking(db, booking_id)
    if user.role == Role.STUDENT.value:
        allowed = booking.student_id == user.id
    elif user.role == Role.OWNER.value:
        allowed = booking.room.property.owner_id == user.id
    else:
        allowed = False
    if not allowed:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Booking not found")

    previous = booking.status
    if previous not in (PENDING, APPROVED):
        raise HTTPException(status.HTTP_409_CONFLICT, f"A {previous} booking cannot be cancelled")
    if user.role == Role.OWNER.value and previous == PENDING:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Reject pending requests instead of cancelling them"
        )

    beds, room_id, pk = booking.occupants, booking.room_id, booking.id
    try:
        flipped = db.execute(
            update(models.Booking)
            .where(models.Booking.id == pk, models.Booking.status == previous)
            .values(status=CANCELLED, updated_at=models.utcnow())
            .execution_options(synchronize_session=False)
        )
        if flipped.rowcount != 1:
            raise _conflict(db, "This booking was changed by someone else. Refresh and try again.")
        if previous == APPROVED:
            restored = db.execute(
                update(models.Room)
                .where(
                    models.Room.id == room_id,
                    models.Room.available_beds + beds <= models.Room.total_beds,
                )
                .values(available_beds=models.Room.available_beds + beds)
                .execution_options(synchronize_session=False)
            )
            if restored.rowcount != 1:
                db.rollback()
                raise HTTPException(
                    status.HTTP_500_INTERNAL_SERVER_ERROR,
                    "Could not restore bed availability; nothing was changed.",
                )
        db.commit()
    except HTTPException:
        raise
    except Exception:
        db.rollback()
        raise
    return load_booking(db, pk)
