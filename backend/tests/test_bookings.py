from datetime import date, timedelta

from conftest import future_date, room_of


def book(client, student, room, occupants=1, **extra):
    body = {"room_id": room["id"], "move_in_date": future_date(), "occupants": occupants, **extra}
    return client.post("/api/bookings", json=body, headers=student["headers"])


def beds(client, prop_id, room_type):
    detail = client.get(f"/api/properties/{prop_id}").json()
    return room_of(detail, room_type)["available_beds"]


def test_student_creates_and_tracks_booking(client, approved_property, register):
    prop = approved_property["property"]
    student = register("student")
    r = book(client, student, room_of(prop, "double"), occupants=2, message="  Hello  ")
    assert r.status_code == 201
    body = r.json()
    assert body["status"] == "pending" and body["occupants"] == 2 and body["message"] == "Hello"
    assert body["property_name"] == prop["property_name"] and body["room_type"] == "double"

    mine = client.get("/api/bookings/mine", headers=student["headers"]).json()
    assert mine["total"] == 1 and mine["items"][0]["id"] == body["id"]
    # a pending request does not hold beds
    assert beds(client, prop["id"], "double") == 4


def test_only_students_can_book(client, approved_property):
    prop = approved_property["property"]
    r = book(client, approved_property["owner"], room_of(prop, "double"))
    assert r.status_code == 403
    assert client.post("/api/bookings", json={"room_id": 1, "move_in_date": future_date(), "occupants": 1}).status_code == 401


def test_booking_validation(client, approved_property, register):
    prop = approved_property["property"]
    student = register("student")
    room = room_of(prop, "double")
    yesterday = (date.today() - timedelta(days=1)).isoformat()
    too_far = (date.today() + timedelta(days=400)).isoformat()
    assert book(client, student, room, move_in_date=yesterday).status_code == 422
    assert book(client, student, room, move_in_date=too_far).status_code == 422
    assert book(client, student, room, occupants=0).status_code == 422
    assert book(client, student, room, message="x" * 501).status_code == 422
    assert book(client, student, {"id": 999999}).status_code == 404


def test_cannot_book_unapproved_property(client, register, make_property):
    owner, student = register("owner"), register("student")
    prop = make_property(owner)
    assert book(client, student, room_of(prop, "double")).status_code == 404


def test_request_cannot_exceed_available_beds(client, approved_property, register):
    prop = approved_property["property"]
    student = register("student")
    assert book(client, student, room_of(prop, "single"), occupants=3).status_code == 409


def test_duplicate_pending_request_blocked(client, approved_property, register):
    prop = approved_property["property"]
    student = register("student")
    room = room_of(prop, "double")
    assert book(client, student, room).status_code == 201
    assert book(client, student, room).status_code == 409


def test_approval_reduces_beds_and_blocks_overbooking(client, approved_property, register):
    prop, owner = approved_property["property"], approved_property["owner"]
    s1, s2 = register("student"), register("student")
    single = room_of(prop, "single")  # 2 beds
    b1 = book(client, s1, single, occupants=2).json()
    b2 = book(client, s2, single, occupants=1).json()  # allowed: still 2 beds free at request time

    ok = client.post(f"/api/bookings/{b1['id']}/approve", headers=owner["headers"])
    assert ok.status_code == 200 and ok.json()["status"] == "approved"
    assert beds(client, prop["id"], "single") == 0

    over = client.post(f"/api/bookings/{b2['id']}/approve", headers=owner["headers"])
    assert over.status_code == 409
    still = client.get("/api/bookings/mine", headers=s2["headers"]).json()["items"][0]
    assert still["status"] == "pending"  # the failed approval changed nothing
    assert beds(client, prop["id"], "single") == 0

    # no beds left, so new requests are refused as well
    assert book(client, register("student"), single).status_code == 409


def test_approval_is_not_repeatable(client, approved_property, register):
    prop, owner = approved_property["property"], approved_property["owner"]
    student = register("student")
    booking = book(client, student, room_of(prop, "double"), occupants=2).json()
    assert client.post(f"/api/bookings/{booking['id']}/approve", headers=owner["headers"]).status_code == 200
    assert client.post(f"/api/bookings/{booking['id']}/approve", headers=owner["headers"]).status_code == 409
    assert client.post(f"/api/bookings/{booking['id']}/reject", headers=owner["headers"]).status_code == 409
    assert beds(client, prop["id"], "double") == 2  # beds were taken exactly once


def test_rejected_booking_does_not_hold_beds(client, approved_property, register):
    prop, owner = approved_property["property"], approved_property["owner"]
    student = register("student")
    booking = book(client, student, room_of(prop, "double"), occupants=2).json()
    r = client.post(f"/api/bookings/{booking['id']}/reject", headers=owner["headers"])
    assert r.status_code == 200 and r.json()["status"] == "rejected"
    assert beds(client, prop["id"], "double") == 4
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=student["headers"]).status_code == 409


def test_cancelling_approved_booking_restores_beds(client, approved_property, register):
    prop, owner = approved_property["property"], approved_property["owner"]
    student = register("student")
    booking = book(client, student, room_of(prop, "double"), occupants=3).json()
    client.post(f"/api/bookings/{booking['id']}/approve", headers=owner["headers"])
    assert beds(client, prop["id"], "double") == 1

    r = client.post(f"/api/bookings/{booking['id']}/cancel", headers=student["headers"])
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert beds(client, prop["id"], "double") == 4
    # cancelling twice must not restore beds twice
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=student["headers"]).status_code == 409
    assert beds(client, prop["id"], "double") == 4


def test_cancelling_pending_booking_leaves_beds_untouched(client, approved_property, register):
    prop = approved_property["property"]
    student = register("student")
    booking = book(client, student, room_of(prop, "double"), occupants=2).json()
    r = client.post(f"/api/bookings/{booking['id']}/cancel", headers=student["headers"])
    assert r.status_code == 200 and r.json()["status"] == "cancelled"
    assert beds(client, prop["id"], "double") == 4


def test_owner_can_cancel_approved_but_must_reject_pending(client, approved_property, register):
    prop, owner = approved_property["property"], approved_property["owner"]
    student = register("student")
    room = room_of(prop, "double")
    b1 = book(client, student, room, occupants=2).json()
    assert client.post(f"/api/bookings/{b1['id']}/cancel", headers=owner["headers"]).status_code == 409
    client.post(f"/api/bookings/{b1['id']}/approve", headers=owner["headers"])
    assert beds(client, prop["id"], "double") == 2
    assert client.post(f"/api/bookings/{b1['id']}/cancel", headers=owner["headers"]).status_code == 200
    assert beds(client, prop["id"], "double") == 4


def test_students_cannot_approve_or_touch_others_bookings(client, approved_property, register):
    prop = approved_property["property"]
    s1, s2 = register("student"), register("student")
    booking = book(client, s1, room_of(prop, "double")).json()
    assert client.post(f"/api/bookings/{booking['id']}/approve", headers=s1["headers"]).status_code == 403
    assert client.post(f"/api/bookings/{booking['id']}/reject", headers=s1["headers"]).status_code == 403
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=s2["headers"]).status_code == 404
    assert client.get("/api/bookings/mine", headers=s2["headers"]).json()["total"] == 0


def test_other_owners_cannot_manage_bookings(client, approved_property, register):
    prop = approved_property["property"]
    student, stranger = register("student"), register("owner")
    booking = book(client, student, room_of(prop, "double")).json()
    assert client.post(f"/api/bookings/{booking['id']}/approve", headers=stranger["headers"]).status_code == 404
    assert client.post(f"/api/bookings/{booking['id']}/reject", headers=stranger["headers"]).status_code == 404
    assert client.post(f"/api/bookings/{booking['id']}/cancel", headers=stranger["headers"]).status_code == 404
    assert client.get("/api/owner/bookings", headers=stranger["headers"]).json()["total"] == 0


def test_owner_booking_list_and_stats(client, approved_property, register):
    prop, owner = approved_property["property"], approved_property["owner"]
    s1, s2 = register("student"), register("student")
    b1 = book(client, s1, room_of(prop, "double")).json()
    book(client, s2, room_of(prop, "single"))
    client.post(f"/api/bookings/{b1['id']}/approve", headers=owner["headers"])

    everything = client.get("/api/owner/bookings", headers=owner["headers"]).json()
    assert everything["total"] == 2
    assert everything["items"][0]["student_name"] and everything["items"][0]["student_phone"]
    pending = client.get("/api/owner/bookings", params={"status": "pending"}, headers=owner["headers"]).json()
    assert pending["total"] == 1

    stats = client.get("/api/owner/stats", headers=owner["headers"]).json()
    assert stats["total_properties"] == 1 and stats["approved_properties"] == 1
    assert stats["total_bookings"] == 2 and stats["pending_bookings"] == 1 and stats["approved_bookings"] == 1


def test_room_total_cannot_drop_below_occupied_beds(client, approved_property, register):
    prop, owner = approved_property["property"], approved_property["owner"]
    student = register("student")
    double = room_of(prop, "double")
    booking = book(client, student, double, occupants=3).json()
    client.post(f"/api/bookings/{booking['id']}/approve", headers=owner["headers"])  # 3 of 4 taken

    too_small = client.put(f"/api/rooms/{double['id']}", json={"room_type": "double", "rent": 6000, "total_beds": 2}, headers=owner["headers"])
    assert too_small.status_code == 409
    grown = client.put(f"/api/rooms/{double['id']}", json={"room_type": "double", "rent": 6000, "total_beds": 10}, headers=owner["headers"])
    assert grown.status_code == 200
    assert grown.json()["total_beds"] == 10 and grown.json()["available_beds"] == 7
