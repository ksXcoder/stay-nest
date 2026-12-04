"""Database models."""
import enum
from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    """Naive UTC timestamp (SQLite does not store time zones)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Role(enum.StrEnum):
    STUDENT = "student"
    OWNER = "owner"
    ADMIN = "admin"


class PropertyType(enum.StrEnum):
    HOSTEL = "hostel"
    PG = "pg"


class ApprovalStatus(enum.StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"


class RoomType(enum.StrEnum):
    SINGLE = "single"
    DOUBLE = "double"
    TRIPLE = "triple"
    DORMITORY = "dormitory"


class BookingStatus(enum.StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    CANCELLED = "cancelled"


def _in_list(column: str, enum_cls: type[enum.StrEnum]) -> str:
    values = ",".join(f"'{m.value}'" for m in enum_cls)
    return f"{column} IN ({values})"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    full_name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    phone: Mapped[str] = mapped_column(String(20))
    password_hash: Mapped[str] = mapped_column(String(128))
    role: Mapped[str] = mapped_column(String(10), index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    properties: Mapped[list["Property"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan"
    )
    bookings: Mapped[list["Booking"]] = relationship(
        back_populates="student", cascade="all, delete-orphan"
    )

    __table_args__ = (CheckConstraint(_in_list("role", Role), name="ck_users_role"),)


class Property(Base):
    __tablename__ = "properties"

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    property_name: Mapped[str] = mapped_column(String(120))
    property_type: Mapped[str] = mapped_column(String(10))
    description: Mapped[str] = mapped_column(Text)
    address: Mapped[str] = mapped_column(String(250))
    locality: Mapped[str] = mapped_column(String(100))
    city: Mapped[str] = mapped_column(String(80), index=True)
    amenities: Mapped[str] = mapped_column(Text, default="", server_default="")  # comma separated
    food_available: Mapped[bool] = mapped_column(Boolean, default=False, server_default="0")
    contact_phone: Mapped[str] = mapped_column(String(20))
    approval_status: Mapped[str] = mapped_column(
        String(10), default=ApprovalStatus.PENDING.value, index=True
    )
    rejection_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    owner: Mapped["User"] = relationship(back_populates="properties")
    rooms: Mapped[list["Room"]] = relationship(
        back_populates="property", cascade="all, delete-orphan", order_by="Room.id"
    )
    images: Mapped[list["PropertyImage"]] = relationship(
        back_populates="property", cascade="all, delete-orphan", order_by="PropertyImage.id"
    )

    __table_args__ = (
        CheckConstraint(_in_list("property_type", PropertyType), name="ck_properties_type"),
        CheckConstraint(_in_list("approval_status", ApprovalStatus), name="ck_properties_status"),
        Index("ix_properties_status_city", "approval_status", "city"),
    )


class Room(Base):
    """A room category inside a property. Bed counts are the source of truth for availability."""

    __tablename__ = "rooms"

    id: Mapped[int] = mapped_column(primary_key=True)
    property_id: Mapped[int] = mapped_column(
        ForeignKey("properties.id", ondelete="CASCADE"), index=True
    )
    room_type: Mapped[str] = mapped_column(String(12))
    rent: Mapped[int] = mapped_column(Integer)  # monthly rent per bed
    total_beds: Mapped[int] = mapped_column(Integer)
    available_beds: Mapped[int] = mapped_column(Integer)
    facilities: Mapped[str | None] = mapped_column(String(300), nullable=True)

    property: Mapped["Property"] = relationship(back_populates="rooms")
    bookings: Mapped[list["Booking"]] = relationship(
        back_populates="room", cascade="all, delete-orphan"
    )

    __table_args__ = (
        UniqueConstraint("property_id", "room_type", name="uq_rooms_property_type"),
        CheckConstraint(_in_list("room_type", RoomType), name="ck_rooms_type"),
        CheckConstraint("rent > 0", name="ck_rooms_rent"),
        CheckConstraint("total_beds > 0", name="ck_rooms_total"),
        CheckConstraint("available_beds >= 0", name="ck_rooms_available_min"),
        CheckConstraint("available_beds <= total_beds", name="ck_rooms_available_max"),
    )


class PropertyImage(Base):
    __tablename__ = "property_images"

    id: Mapped[int] = mapped_column(primary_key=True)
    property_id: Mapped[int] = mapped_column(
        ForeignKey("properties.id", ondelete="CASCADE"), index=True
    )
    image_path: Mapped[str] = mapped_column(String(255))  # relative to UPLOAD_DIR
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    property: Mapped["Property"] = relationship(back_populates="images")


class Booking(Base):
    """A booking request. The property is reached through the room (no duplicate FK)."""

    __tablename__ = "bookings"

    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    room_id: Mapped[int] = mapped_column(ForeignKey("rooms.id", ondelete="CASCADE"))
    move_in_date: Mapped[date] = mapped_column(Date)
    occupants: Mapped[int] = mapped_column(Integer)
    message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    status: Mapped[str] = mapped_column(String(10), default=BookingStatus.PENDING.value)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, onupdate=utcnow)

    student: Mapped["User"] = relationship(back_populates="bookings")
    room: Mapped["Room"] = relationship(back_populates="bookings")

    __table_args__ = (
        CheckConstraint(_in_list("status", BookingStatus), name="ck_bookings_status"),
        CheckConstraint("occupants > 0", name="ck_bookings_occupants"),
        Index("ix_bookings_room_status", "room_id", "status"),
        Index("ix_bookings_status", "status"),
    )
