"""Load demo data:  python -m app.seed   (add --reset to wipe the database first).

Creates demo owners, students, properties and bookings. It never creates an administrator;
use `python -m app.cli create-admin` for that.
"""
import sys
from datetime import date, timedelta

from sqlalchemy import select

from . import models, schemas
from .config import settings
from .database import Base, SessionLocal, engine, init_db
from .security import hash_password
from .services import booking_service as bookings
from .services import property_service as props

OWNERS = [
    ("Rakesh Sharma", "owner1@example.com", "9810011001"),
    ("Meera Iyer", "owner2@example.com", "9820022002"),
]
STUDENTS = [
    ("Aarav Singh", "student1@example.com", "9876543210"),
    ("Priya Nair", "student2@example.com", "9876501234"),
    ("Kabir Khan", "student3@example.com", "9812345678"),
]

R = schemas.RoomIn
PROPERTIES = [
    (0, "approved", dict(
        property_name="Green Valley Boys Hostel", property_type="hostel", city="Greater Noida", locality="Knowledge Park III",
        address="Plot 14, Knowledge Park III, Greater Noida, Uttar Pradesh", food_available=True, contact_phone="9810011001",
        description="Five minutes from the university gate. Three meals a day, 24x7 power backup and a quiet study hall on the ground floor.",
        amenities=["WiFi", "Laundry", "Power backup", "Study hall", "CCTV"],
        rooms=[R(room_type="double", rent=6500, total_beds=12, facilities="Fan, study table, shared bathroom"),
               R(room_type="triple", rent=5200, total_beds=15, facilities="Fan, cupboard, shared bathroom"),
               R(room_type="dormitory", rent=3800, total_beds=20, facilities="Bunk beds, locker")])),
    (0, "approved", dict(
        property_name="Sunrise PG for Women", property_type="pg", city="Noida", locality="Sector 62",
        address="B-22, Sector 62, Noida, Uttar Pradesh", food_available=True, contact_phone="9810011001",
        description="Safe, well-lit PG near the Sector 62 metro station with a resident warden, home-style meals and a rooftop sit-out.",
        amenities=["WiFi", "AC", "Geyser", "Warden", "Housekeeping"],
        rooms=[R(room_type="single", rent=11000, total_beds=6, facilities="AC, attached bathroom, wardrobe"),
               R(room_type="double", rent=8500, total_beds=10, facilities="AC, attached bathroom")])),
    (1, "approved", dict(
        property_name="Koramangala Co-living Nest", property_type="pg", city="Bengaluru", locality="Koramangala",
        address="45, 5th Block, Koramangala, Bengaluru, Karnataka", food_available=False, contact_phone="9820022002",
        description="Furnished rooms for working professionals with a shared kitchen, high-speed internet and a common lounge.",
        amenities=["WiFi", "Shared kitchen", "Washing machine", "Parking", "Lounge"],
        rooms=[R(room_type="single", rent=14500, total_beds=5, facilities="Furnished, attached bathroom"),
               R(room_type="double", rent=9500, total_beds=8, facilities="Furnished, shared bathroom")])),
    (1, "approved", dict(
        property_name="Campus Corner Hostel", property_type="hostel", city="Pune", locality="Kothrud",
        address="Lane 3, Kothrud, Pune, Maharashtra", food_available=True, contact_phone="9820022002",
        description="Budget hostel close to engineering colleges. Mess with veg and non-veg options and a games room.",
        amenities=["WiFi", "Mess", "Games room", "Laundry"],
        rooms=[R(room_type="triple", rent=4800, total_beds=18, facilities="Fan, cupboard"),
               R(room_type="dormitory", rent=3500, total_beds=24, facilities="Bunk beds, locker")])),
    (0, "approved", dict(
        property_name="Metro View Stay", property_type="pg", city="Delhi", locality="Laxmi Nagar",
        address="Gali 5, Laxmi Nagar, Delhi", food_available=True, contact_phone="9810011001",
        description="Walking distance to Laxmi Nagar metro. Popular with competitive exam aspirants; quiet hours after 10 pm.",
        amenities=["WiFi", "Library", "Water purifier", "Power backup"],
        rooms=[R(room_type="double", rent=7000, total_beds=2, facilities="Fan, study table"),
               R(room_type="triple", rent=5500, total_beds=9, facilities="Fan, study table")])),
    (1, "pending", dict(
        property_name="Lakeside Residency", property_type="pg", city="Hyderabad", locality="Madhapur",
        address="Road 12, Madhapur, Hyderabad, Telangana", food_available=True, contact_phone="9820022002",
        description="New PG for IT professionals with gym access and a rooftop garden. Awaiting approval.",
        amenities=["WiFi", "Gym", "AC", "Parking"],
        rooms=[R(room_type="single", rent=13000, total_beds=10, facilities="AC, attached bathroom")])),
    (0, "rejected", dict(
        property_name="Cheap Rooms Near Station", property_type="pg", city="Delhi", locality="Paharganj",
        address="Main Bazaar, Paharganj, Delhi", food_available=False, contact_phone="9810011001",
        description="Basic rooms available for monthly stay near the railway station. Details to be updated.",
        amenities=["Fan"],
        rooms=[R(room_type="triple", rent=2500, total_beds=6, facilities="Fan")])),
]


def seed(db) -> None:
    if db.scalar(select(models.User.id).where(models.User.email == OWNERS[0][1])):
        print("Demo data already present. Use --reset to start over.")
        return
    pw = hash_password(settings.SEED_PASSWORD)
    owners = [models.User(full_name=n, email=e, phone=p, password_hash=pw, role="owner") for n, e, p in OWNERS]
    students = [models.User(full_name=n, email=e, phone=p, password_hash=pw, role="student") for n, e, p in STUDENTS]
    db.add_all(owners + students)
    db.commit()

    created: list[models.Property] = []
    for owner_idx, status, payload in PROPERTIES:
        data = schemas.PropertyCreate(**{k: v for k, v in payload.items()})
        prop = models.Property(
            owner_id=owners[owner_idx].id,
            property_name=data.property_name, property_type=data.property_type, description=data.description,
            address=data.address, locality=data.locality, city=data.city, food_available=data.food_available,
            contact_phone=data.contact_phone, amenities=",".join(data.amenities), approval_status=status,
            rejection_reason="Photos and complete address details are missing." if status == "rejected" else None,
            rooms=[props.build_room(r) for r in data.rooms],
        )
        db.add(prop)
        created.append(prop)
    db.commit()

    def room_of(prop_idx: int, room_type: str) -> models.Room:
        return next(r for r in created[prop_idx].rooms if r.room_type == room_type)

    move_in = date.today() + timedelta(days=14)
    plan = [  # (student, property, room type, occupants, outcome)
        (0, 0, "double", 1, "approve"),
        (1, 1, "single", 1, "approve"),
        (2, 0, "triple", 2, "pending"),
        (0, 3, "triple", 1, "reject"),
        (1, 2, "double", 1, "cancel"),
        (2, 4, "double", 2, "approve"),  # fills this room completely
    ]
    for student_idx, prop_idx, room_type, occupants, outcome in plan:
        student = students[student_idx]
        owner = owners[PROPERTIES[prop_idx][0]]
        booking = bookings.create_booking(db, student, schemas.BookingCreate(
            room_id=room_of(prop_idx, room_type).id, move_in_date=move_in, occupants=occupants,
            message="Looking forward to moving in.",
        ))
        if outcome == "approve":
            bookings.approve_booking(db, owner, booking.id)
        elif outcome == "reject":
            bookings.reject_booking(db, owner, booking.id)
        elif outcome == "cancel":
            bookings.cancel_booking(db, student, booking.id)

    print("Demo data created.")
    print(f"  Owners:   {', '.join(e for _, e, _ in OWNERS)}")
    print(f"  Students: {', '.join(e for _, e, _ in STUDENTS)}")
    print(f"  Password for all demo accounts: {settings.SEED_PASSWORD}")


def main() -> None:
    if "--reset" in sys.argv:
        Base.metadata.drop_all(bind=engine)
    init_db()
    with SessionLocal() as db:
        seed(db)


if __name__ == "__main__":
    main()
