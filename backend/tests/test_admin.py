import pytest

from app.cli import AdminExistsError, create_admin
from conftest import PASSWORD, future_date, room_of


def test_stats_reflect_platform_activity(client, admin, approved_property, register):
    student = register("student")
    client.post("/api/bookings", json={"room_id": room_of(approved_property["property"], "double")["id"], "move_in_date": future_date(), "occupants": 1}, headers=student["headers"])
    stats = client.get("/api/admin/stats", headers=admin["headers"]).json()
    assert stats["total_students"] == 1 and stats["total_owners"] == 1
    assert stats["total_properties"] == 1 and stats["approved_properties"] == 1 and stats["pending_properties"] == 0
    assert stats["total_bookings"] == 1 and stats["pending_bookings"] == 1


def test_admin_user_listing_and_filters(client, admin, register):
    register("student"), register("owner")
    everyone = client.get("/api/admin/users", headers=admin["headers"]).json()
    assert everyone["total"] == 3
    owners = client.get("/api/admin/users", params={"role": "owner"}, headers=admin["headers"]).json()
    assert owners["total"] == 1 and owners["items"][0]["role"] == "owner"
    assert client.get("/api/admin/users", params={"q": "student"}, headers=admin["headers"]).json()["total"] == 1


def test_admin_cannot_suspend_self_or_other_admins(client, admin, db):
    me = client.get("/api/auth/me", headers=admin["headers"]).json()
    assert client.patch(f"/api/admin/users/{me['id']}", json={"is_active": False}, headers=admin["headers"]).status_code == 400
    other = create_admin(db, full_name="Second Admin", email="admin2@example.com", phone="9000000001", password=PASSWORD)
    assert client.patch(f"/api/admin/users/{other.id}", json={"is_active": False}, headers=admin["headers"]).status_code == 400
    assert client.patch("/api/admin/users/9999", json={"is_active": False}, headers=admin["headers"]).status_code == 404


def test_admin_property_review_queue(client, admin, register, make_property):
    owner = register("owner")
    make_property(owner)
    make_property(owner, property_name="Second Place")
    pending = client.get("/api/admin/properties", params={"approval_status": "pending"}, headers=admin["headers"]).json()
    assert pending["total"] == 2
    prop_id = pending["items"][0]["id"]
    assert client.get(f"/api/properties/{prop_id}", headers=admin["headers"]).status_code == 200  # admin can view unapproved


def test_admin_can_remove_listing_with_bookings(client, admin, approved_property, register):
    prop = approved_property["property"]
    student = register("student")
    client.post("/api/bookings", json={"room_id": room_of(prop, "double")["id"], "move_in_date": future_date(), "occupants": 1}, headers=student["headers"])
    assert client.delete(f"/api/admin/properties/{prop['id']}", headers=admin["headers"]).status_code == 204
    assert client.get(f"/api/properties/{prop['id']}").status_code == 404
    assert client.get("/api/bookings/mine", headers=student["headers"]).json()["total"] == 0
    assert client.delete(f"/api/admin/properties/{prop['id']}", headers=admin["headers"]).status_code == 404


def test_admin_booking_monitor(client, admin, approved_property, register):
    prop, owner = approved_property["property"], approved_property["owner"]
    student = register("student")
    b = client.post("/api/bookings", json={"room_id": room_of(prop, "double")["id"], "move_in_date": future_date(), "occupants": 1}, headers=student["headers"]).json()
    client.post(f"/api/bookings/{b['id']}/approve", headers=owner["headers"])
    approved = client.get("/api/admin/bookings", params={"status": "approved"}, headers=admin["headers"]).json()
    assert approved["total"] == 1 and approved["items"][0]["id"] == b["id"]
    assert client.get("/api/admin/bookings", params={"status": "cancelled"}, headers=admin["headers"]).json()["total"] == 0


def test_create_admin_command_logic(db, client):
    admin = create_admin(db, full_name="Root Admin", email="Root@Example.com", phone="9000000002", password=PASSWORD)
    assert admin.role == "admin" and admin.email == "root@example.com"
    assert admin.password_hash != PASSWORD
    with pytest.raises(AdminExistsError):
        create_admin(db, full_name="Root Admin", email="root@example.com", phone="9000000002", password=PASSWORD)
    assert client.post("/api/auth/login", json={"email": "root@example.com", "password": PASSWORD}).status_code == 200
