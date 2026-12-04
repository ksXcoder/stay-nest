from conftest import PNG_BYTES, future_date, property_payload, room_of


def test_new_listing_is_pending_and_hidden_until_approved(client, register, make_property, approve):
    owner = register("owner")
    prop = make_property(owner)
    assert prop["approval_status"] == "pending"
    assert prop["rooms"][0]["available_beds"] == prop["rooms"][0]["total_beds"]

    assert client.get("/api/properties").json()["total"] == 0
    assert client.get(f"/api/properties/{prop['id']}").status_code == 404
    # the owner can still see it
    assert client.get(f"/api/properties/{prop['id']}", headers=owner["headers"]).status_code == 200

    approve(prop)
    listing = client.get("/api/properties").json()
    assert listing["total"] == 1
    assert listing["items"][0]["starting_rent"] == 6000
    assert client.get(f"/api/properties/{prop['id']}").status_code == 200


def test_only_owners_can_create_properties(client, register):
    student = register("student")
    r = client.post("/api/properties", json=property_payload(), headers=student["headers"])
    assert r.status_code == 403
    assert client.post("/api/properties", json=property_payload()).status_code == 401


def test_property_validation(client, register):
    owner = register("owner")
    for bad in (
        {"property_name": "ab"},
        {"property_type": "hotel"},
        {"contact_phone": "abc"},
        {"rooms": []},
        {"rooms": [{"room_type": "single", "rent": 0, "total_beds": 2}]},
        {"rooms": [{"room_type": "single", "rent": 5000, "total_beds": 0}]},
        {"rooms": [{"room_type": "single", "rent": 5000, "total_beds": 2}, {"room_type": "single", "rent": 6000, "total_beds": 1}]},
    ):
        r = client.post("/api/properties", json=property_payload(**bad), headers=owner["headers"])
        assert r.status_code == 422, bad


def test_owner_can_only_manage_own_properties(client, register, make_property):
    owner_a, owner_b = register("owner"), register("owner")
    prop = make_property(owner_a)
    update = property_payload(property_name="Hijacked Name")
    del update["rooms"]
    assert client.put(f"/api/properties/{prop['id']}", json=update, headers=owner_b["headers"]).status_code == 404
    assert client.delete(f"/api/properties/{prop['id']}", headers=owner_b["headers"]).status_code == 404
    room_id = prop["rooms"][0]["id"]
    room_body = {"room_type": "double", "rent": 1, "total_beds": 5}
    assert client.put(f"/api/rooms/{room_id}", json=room_body, headers=owner_b["headers"]).status_code == 404
    assert client.delete(f"/api/rooms/{room_id}", headers=owner_b["headers"]).status_code == 404
    assert client.post(f"/api/properties/{prop['id']}/rooms", json={"room_type": "triple", "rent": 4000, "total_beds": 3}, headers=owner_b["headers"]).status_code == 404

    assert client.get("/api/owner/properties", headers=owner_b["headers"]).json() == []
    assert len(client.get("/api/owner/properties", headers=owner_a["headers"]).json()) == 1


def test_owner_can_edit_and_delete_own_property(client, register, make_property):
    owner = register("owner")
    prop = make_property(owner)
    update = property_payload(property_name="Renamed Hostel", food_available=False)
    del update["rooms"]
    r = client.put(f"/api/properties/{prop['id']}", json=update, headers=owner["headers"])
    assert r.status_code == 200
    assert r.json()["property_name"] == "Renamed Hostel" and r.json()["food_available"] is False
    assert client.delete(f"/api/properties/{prop['id']}", headers=owner["headers"]).status_code == 204
    assert client.get(f"/api/properties/{prop['id']}", headers=owner["headers"]).status_code == 404


def test_admin_rejection_and_resubmission(client, register, make_property, admin, approve):
    owner = register("owner")
    prop = make_property(owner)

    assert client.post(f"/api/admin/properties/{prop['id']}/reject", json={"reason": "x"}, headers=admin["headers"]).status_code == 422
    r = client.post(f"/api/admin/properties/{prop['id']}/reject", json={"reason": "Photos are missing"}, headers=admin["headers"])
    assert r.status_code == 200 and r.json()["approval_status"] == "rejected"
    assert r.json()["rejection_reason"] == "Photos are missing"
    assert client.get("/api/properties").json()["total"] == 0

    update = property_payload(description="Updated description with photos described.")
    del update["rooms"]
    again = client.put(f"/api/properties/{prop['id']}", json=update, headers=owner["headers"])
    assert again.json()["approval_status"] == "pending" and again.json()["rejection_reason"] is None

    approve(prop)
    assert client.get("/api/properties").json()["total"] == 1


def test_only_admin_can_approve(client, register, make_property):
    owner = register("owner")
    prop = make_property(owner)
    assert client.post(f"/api/admin/properties/{prop['id']}/approve", headers=owner["headers"]).status_code == 403


def test_search_and_filters(client, register, make_property, approve):
    owner = register("owner")
    cheap = approve(make_property(owner, property_name="Budget Bunk", city="Pune", locality="Kothrud", property_type="hostel", food_available=False,
                                   rooms=[{"room_type": "dormitory", "rent": 3000, "total_beds": 10}]))
    mid = approve(make_property(owner, property_name="Comfort PG", city="Noida", locality="Sector 62", property_type="pg", food_available=True,
                                 rooms=[{"room_type": "double", "rent": 7000, "total_beds": 4}]))
    approve(make_property(owner, property_name="Luxe Suites", city="noida", locality="Sector 18", property_type="pg", food_available=True,
                          rooms=[{"room_type": "single", "rent": 15000, "total_beds": 3}]))
    make_property(owner, property_name="Pending Place", city="Pune")  # never approved

    def names(**params):
        return sorted(p["property_name"] for p in client.get("/api/properties", params=params).json()["items"])

    assert len(names()) == 3
    assert names(q="comfort") == ["Comfort PG"]
    assert names(q="kothrud") == ["Budget Bunk"]
    assert names(city="NOIDA") == ["Comfort PG", "Luxe Suites"]
    assert names(property_type="hostel") == ["Budget Bunk"]
    assert names(food_available="true") == ["Comfort PG", "Luxe Suites"]
    assert names(food_available="false") == ["Budget Bunk"]
    assert names(min_rent=5000, max_rent=10000) == ["Comfort PG"]
    assert names(max_rent=3500) == ["Budget Bunk"]
    assert names(room_type="single") == ["Luxe Suites"]
    assert names(room_type="double", max_rent=3000) == []
    assert client.get("/api/properties", params={"min_rent": 9000, "max_rent": 100}).status_code == 422
    # wildcard characters are treated literally
    assert names(q="%") == []

    asc = [p["property_name"] for p in client.get("/api/properties", params={"sort": "price_asc"}).json()["items"]]
    assert asc == ["Budget Bunk", "Comfort PG", "Luxe Suites"]
    paged = client.get("/api/properties", params={"page_size": 2, "page": 2}).json()
    assert paged["total"] == 3 and len(paged["items"]) == 1

    assert client.get("/api/properties/cities").json() == ["Noida", "Pune"]
    assert cheap["id"] != mid["id"]


def test_availability_flag_follows_beds(client, approved_property, register):
    prop = approved_property["property"]
    student = register("student")
    for room_type, beds in (("double", 4), ("single", 2)):
        client_booking = client.post("/api/bookings", json={"room_id": room_of(prop, room_type)["id"], "move_in_date": future_date(), "occupants": beds}, headers=student["headers"])
        assert client_booking.status_code == 201
        assert client.post(f"/api/bookings/{client_booking.json()['id']}/approve", headers=approved_property["owner"]["headers"]).status_code == 200
    card = client.get("/api/properties").json()["items"][0]
    assert card["is_available"] is False and card["total_available_beds"] == 0
    assert client.get("/api/properties", params={"available_only": "true"}).json()["total"] == 0


def test_image_upload_and_delete(client, register, make_property):
    owner = register("owner")
    prop = make_property(owner)
    files = [("files", ("a.png", PNG_BYTES, "image/png")), ("files", ("b.png", PNG_BYTES, "image/png"))]
    r = client.post(f"/api/properties/{prop['id']}/images", files=files, headers=owner["headers"])
    assert r.status_code == 201 and len(r.json()) == 2
    url = r.json()[0]["url"]
    assert url.startswith("/uploads/properties/")
    assert client.get(url).status_code == 200

    detail = client.get(f"/api/properties/{prop['id']}", headers=owner["headers"]).json()
    assert len(detail["images"]) == 2 and detail["cover_image"] == detail["images"][0]["url"]

    assert client.delete(f"/api/properties/{prop['id']}/images/{r.json()[0]['id']}", headers=owner["headers"]).status_code == 204
    assert client.get(url).status_code == 404


def test_image_upload_rejects_bad_files_and_strangers(client, register, make_property):
    owner, other = register("owner"), register("owner")
    prop = make_property(owner)
    fake = [("files", ("evil.png", b"<script>alert(1)</script>", "image/png"))]
    assert client.post(f"/api/properties/{prop['id']}/images", files=fake, headers=owner["headers"]).status_code == 400
    ok = [("files", ("a.png", PNG_BYTES, "image/png"))]
    assert client.post(f"/api/properties/{prop['id']}/images", files=ok, headers=other["headers"]).status_code == 404
    assert client.post(f"/api/properties/{prop['id']}/images", files=ok).status_code == 401


def test_room_management(client, register, make_property):
    owner = register("owner")
    prop = make_property(owner)
    double = room_of(prop, "double")

    added = client.post(f"/api/properties/{prop['id']}/rooms", json={"room_type": "triple", "rent": 4500, "total_beds": 6}, headers=owner["headers"])
    assert added.status_code == 201 and added.json()["available_beds"] == 6
    dup = client.post(f"/api/properties/{prop['id']}/rooms", json={"room_type": "triple", "rent": 4500, "total_beds": 6}, headers=owner["headers"])
    assert dup.status_code == 409

    updated = client.put(f"/api/rooms/{double['id']}", json={"room_type": "double", "rent": 6500, "total_beds": 8, "facilities": "AC"}, headers=owner["headers"])
    assert updated.status_code == 200
    assert updated.json()["rent"] == 6500 and updated.json()["total_beds"] == 8 and updated.json()["available_beds"] == 8

    assert client.delete(f"/api/rooms/{added.json()['id']}", headers=owner["headers"]).status_code == 204


def test_cannot_delete_last_room_or_property_with_active_bookings(client, approved_property, register):
    owner, prop = approved_property["owner"], approved_property["property"]
    student = register("student")
    single, double = room_of(prop, "single"), room_of(prop, "double")
    booking = client.post("/api/bookings", json={"room_id": single["id"], "move_in_date": future_date(), "occupants": 1}, headers=student["headers"]).json()

    assert client.delete(f"/api/rooms/{single['id']}", headers=owner["headers"]).status_code == 409  # active booking
    assert client.delete(f"/api/properties/{prop['id']}", headers=owner["headers"]).status_code == 409

    client.post(f"/api/bookings/{booking['id']}/reject", headers=owner["headers"])
    assert client.delete(f"/api/rooms/{single['id']}", headers=owner["headers"]).status_code == 204
    assert client.delete(f"/api/rooms/{double['id']}", headers=owner["headers"]).status_code == 409  # last room
    assert client.delete(f"/api/properties/{prop['id']}", headers=owner["headers"]).status_code == 204
