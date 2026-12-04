"""Pydantic request/response schemas with input validation."""
import re
from datetime import date, datetime, timedelta
from typing import Annotated, Generic, Literal, TypeVar

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    PlainSerializer,
    StringConstraints,
    field_validator,
)

# ---------- reusable field types ----------

UTCDateTime = Annotated[datetime, PlainSerializer(lambda d: d.isoformat() + "Z", return_type=str)]

_PHONE_RE = re.compile(r"^\+?[0-9]{10,13}$")


def _clean_phone(value: str) -> str:
    cleaned = re.sub(r"[\s-]", "", value)
    if not _PHONE_RE.match(cleaned):
        raise ValueError("Enter a valid phone number (10 to 13 digits)")
    return cleaned


def _check_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters")
    if len(value.encode("utf-8")) > 72:
        raise ValueError("Password must be at most 72 bytes long")
    if not re.search(r"[A-Za-z]", value) or not re.search(r"[0-9]", value):
        raise ValueError("Password must contain at least one letter and one number")
    return value


Phone = Annotated[str, StringConstraints(strip_whitespace=True), AfterValidator(_clean_phone)]
Password = Annotated[str, AfterValidator(_check_password)]
PersonName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]

PropertyTypeLiteral = Literal["hostel", "pg"]
RoomTypeLiteral = Literal["single", "double", "triple", "dormitory"]
BookingStatusLiteral = Literal["pending", "approved", "rejected", "cancelled"]
ApprovalStatusLiteral = Literal["pending", "approved", "rejected"]
RoleLiteral = Literal["student", "owner", "admin"]

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


# ---------- auth & users ----------


class RegisterIn(BaseModel):
    full_name: PersonName
    email: EmailStr
    phone: Phone
    password: Password
    role: Literal["student", "owner"]

    @field_validator("email")
    @classmethod
    def lower_email(cls, v: str) -> str:
        return v.lower()


class AdminCreateIn(BaseModel):
    """Used by the `create-admin` command only; there is no public admin registration."""

    full_name: PersonName
    email: EmailStr
    phone: Phone
    password: Password

    @field_validator("email")
    @classmethod
    def lower_email(cls, v: str) -> str:
        return v.lower()


class LoginIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)


class ProfileUpdate(BaseModel):
    full_name: PersonName
    phone: Phone


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: Password


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    phone: str
    role: str
    is_active: bool
    created_at: UTCDateTime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserStatusUpdate(BaseModel):
    is_active: bool


# ---------- rooms ----------


class RoomIn(BaseModel):
    room_type: RoomTypeLiteral
    rent: int = Field(gt=0, le=1_000_000, description="Monthly rent per bed")
    total_beds: int = Field(ge=1, le=100)
    facilities: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] | None = None

    @field_validator("facilities")
    @classmethod
    def empty_to_none(cls, v: str | None) -> str | None:
        return v or None


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_type: str
    rent: int
    total_beds: int
    available_beds: int
    facilities: str | None


# ---------- properties ----------

_Text = StringConstraints(strip_whitespace=True)


class PropertyBase(BaseModel):
    property_name: Annotated[str, _Text, Field(min_length=3, max_length=120)]
    property_type: PropertyTypeLiteral
    description: Annotated[str, _Text, Field(min_length=10, max_length=3000)]
    address: Annotated[str, _Text, Field(min_length=5, max_length=250)]
    locality: Annotated[str, _Text, Field(min_length=2, max_length=100)]
    city: Annotated[str, _Text, Field(min_length=2, max_length=80)]
    food_available: bool = False
    contact_phone: Phone
    amenities: list[Annotated[str, _Text, Field(min_length=1, max_length=40)]] = Field(
        default_factory=list, max_length=20
    )

    @field_validator("amenities")
    @classmethod
    def clean_amenities(cls, items: list[str]) -> list[str]:
        seen: set[str] = set()
        result: list[str] = []
        for item in items:
            item = item.replace(",", " ").strip()
            if item and item.lower() not in seen:
                seen.add(item.lower())
                result.append(item)
        return result


class PropertyCreate(PropertyBase):
    rooms: list[RoomIn] = Field(min_length=1, max_length=10)

    @field_validator("rooms")
    @classmethod
    def unique_room_types(cls, rooms: list[RoomIn]) -> list[RoomIn]:
        types = [r.room_type for r in rooms]
        if len(types) != len(set(types)):
            raise ValueError("Each room type can only be added once per property")
        return rooms


class PropertyUpdate(PropertyBase):
    pass


class RejectIn(BaseModel):
    reason: Annotated[str, _Text, Field(min_length=3, max_length=300)]


class ImageOut(BaseModel):
    id: int
    url: str


class PropertyCardOut(BaseModel):
    id: int
    property_name: str
    property_type: str
    locality: str
    city: str
    food_available: bool
    starting_rent: int | None
    total_available_beds: int
    is_available: bool
    room_types: list[str]
    cover_image: str | None
    owner_name: str
    approval_status: str
    rejection_reason: str | None
    created_at: UTCDateTime


class PropertyDetailOut(PropertyCardOut):
    description: str
    address: str
    amenities: list[str]
    contact_phone: str
    rooms: list[RoomOut]
    images: list[ImageOut]


# ---------- bookings ----------


class BookingCreate(BaseModel):
    room_id: int
    move_in_date: date
    occupants: int = Field(ge=1, le=10)
    message: Annotated[str, _Text, Field(max_length=500)] | None = None

    @field_validator("message")
    @classmethod
    def empty_to_none(cls, v: str | None) -> str | None:
        return v or None

    @field_validator("move_in_date")
    @classmethod
    def sensible_date(cls, v: date) -> date:
        today = date.today()
        if v < today:
            raise ValueError("Move-in date cannot be in the past")
        if v > today + timedelta(days=365):
            raise ValueError("Move-in date must be within the next 12 months")
        return v


class BookingOut(BaseModel):
    id: int
    status: str
    move_in_date: date
    occupants: int
    message: str | None
    created_at: UTCDateTime
    updated_at: UTCDateTime
    student_id: int
    student_name: str
    student_email: str
    student_phone: str
    property_id: int
    property_name: str
    city: str
    contact_phone: str
    room_id: int
    room_type: str
    rent: int


# ---------- dashboards ----------


class OwnerStats(BaseModel):
    total_properties: int
    approved_properties: int
    pending_properties: int
    rejected_properties: int
    total_bookings: int
    pending_bookings: int
    approved_bookings: int


class AdminStats(BaseModel):
    total_students: int
    total_owners: int
    total_properties: int
    approved_properties: int
    pending_properties: int
    rejected_properties: int
    total_bookings: int
    pending_bookings: int
    approved_bookings: int
    rejected_bookings: int
    cancelled_bookings: int
