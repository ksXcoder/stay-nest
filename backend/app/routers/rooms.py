from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from .. import models, schemas
from ..database import get_db
from ..deps import require_owner
from ..services import property_service as svc

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


def _owned_room(db: Session, owner: models.User, room_id: int) -> models.Room:
    room = db.get(models.Room, room_id)
    if room is None or room.property.owner_id != owner.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Room not found")
    return room


@router.put("/{room_id}", response_model=schemas.RoomOut)
def update_room(
    room_id: int,
    data: schemas.RoomIn,
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    room = _owned_room(db, owner, room_id)
    svc.update_room(db, room, data)
    db.expire_all()
    return db.get(models.Room, room_id)


@router.delete("/{room_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_room(
    room_id: int,
    owner: models.User = Depends(require_owner),
    db: Session = Depends(get_db),
):
    room = _owned_room(db, owner, room_id)
    if len(room.property.rooms) <= 1:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "A property needs at least one room type. Add another before removing this one."
        )
    if svc.active_booking_count(db, room_id=room.id):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This room has pending or approved bookings. Reject or cancel them first.",
        )
    db.delete(room)
    db.commit()
