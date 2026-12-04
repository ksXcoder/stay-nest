import itertools
import os
import tempfile
from datetime import date, timedelta

# Configure an isolated database and upload folder BEFORE the app is imported.
_TMP = tempfile.mkdtemp(prefix="staynest-tests-")
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP}/test.db"
os.environ["UPLOAD_DIR"] = f"{_TMP}/uploads"
os.environ["SECRET_KEY"] = "test-secret-key-for-unit-tests-only-0123456789"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.cli import create_admin  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402

PASSWORD = "Secret123"
PNG_BYTES = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


@pytest.fixture(autouse=True)
def clean_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def register(client):
    counter = itertools.count(1)

    def _register(role="student", **overrides):
        n = next(counter)
        payload = {
            "full_name": f"Test {role.title()} {n}",
            "email": f"{role}{n}@example.com",
            "phone": f"98{n:08d}",
            "password": PASSWORD,
            "role": role,
        }
        payload.update(overrides)
        response = client.post("/api/auth/register", json=payload)
        assert response.status_code == 201, response.text
        body = response.json()
        return {
            "user": body["user"],
            "email": payload["email"],
            "headers": {"Authorization": f"Bearer {body['access_token']}"},
        }

    return _register


@pytest.fixture
def admin(client, db):
    create_admin(db, full_name="Site Admin", email="admin@example.com", phone="9000000000", password=PASSWORD)
    response = client.post("/api/auth/login", json={"email": "admin@example.com", "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"headers": {"Authorization": f"Bearer {response.json()['access_token']}"}}


def property_payload(**overrides):
    payload = {
        "property_name": "Test Hostel",
        "property_type": "hostel",
        "description": "A clean and friendly hostel near the university.",
        "address": "12 Main Road, Sector 5",
        "locality": "Sector 5",
        "city": "Noida",
        "food_available": True,
        "contact_phone": "9876543210",
        "amenities": ["WiFi", "Laundry"],
        "rooms": [
            {"room_type": "double", "rent": 6000, "total_beds": 4, "facilities": "Fan"},
            {"room_type": "single", "rent": 9000, "total_beds": 2},
        ],
    }
    payload.update(overrides)
    return payload


@pytest.fixture
def make_property(client):
    def _make(owner, **overrides):
        response = client.post("/api/properties", json=property_payload(**overrides), headers=owner["headers"])
        assert response.status_code == 201, response.text
        return response.json()

    return _make


@pytest.fixture
def approve(client, admin):
    def _approve(prop):
        response = client.post(f"/api/admin/properties/{prop['id']}/approve", headers=admin["headers"])
        assert response.status_code == 200, response.text
        return response.json()

    return _approve


@pytest.fixture
def approved_property(register, make_property, approve):
    """An approved property with a double room (4 beds) and a single room (2 beds)."""
    owner = register("owner")
    prop = approve(make_property(owner))
    return {"owner": owner, "property": prop}


def future_date(days=10):
    return (date.today() + timedelta(days=days)).isoformat()


def room_of(prop, room_type):
    return next(r for r in prop["rooms"] if r["room_type"] == room_type)
