from conftest import PASSWORD


def test_register_student_returns_token_and_hashes_password(client, db):
    r = client.post("/api/auth/register", json={
        "full_name": "Asha Rao", "email": "Asha@Example.com", "phone": "98765 43210",
        "password": PASSWORD, "role": "student",
    })
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["email"] == "asha@example.com"
    assert body["user"]["phone"] == "9876543210"
    assert body["user"]["role"] == "student"
    assert "password" not in body["user"] and "password_hash" not in body["user"]

    from app.models import User
    stored = db.query(User).one()
    assert stored.password_hash != PASSWORD and stored.password_hash.startswith("$2")


def test_duplicate_email_rejected(client, register):
    first = register("student")
    r = client.post("/api/auth/register", json={
        "full_name": "Someone Else", "email": first["email"], "phone": "9876543210",
        "password": PASSWORD, "role": "owner",
    })
    assert r.status_code == 409


def test_cannot_self_register_as_admin(client):
    r = client.post("/api/auth/register", json={
        "full_name": "Evil User", "email": "evil@example.com", "phone": "9876543210",
        "password": PASSWORD, "role": "admin",
    })
    assert r.status_code == 422


def test_registration_validation(client):
    base = {"full_name": "Asha Rao", "email": "asha@example.com", "phone": "9876543210",
            "password": PASSWORD, "role": "student"}
    for bad in (
        {"password": "short1"},
        {"password": "onlyletters"},
        {"password": "12345678"},
        {"email": "not-an-email"},
        {"phone": "123"},
        {"full_name": "A"},
    ):
        r = client.post("/api/auth/register", json={**base, **bad})
        assert r.status_code == 422, bad
        assert "detail" in r.json() and "errors" in r.json()


def test_login_success_and_failures(client, register):
    user = register("student")
    ok = client.post("/api/auth/login", json={"email": user["email"].upper(), "password": PASSWORD})
    assert ok.status_code == 200 and ok.json()["access_token"]
    assert client.post("/api/auth/login", json={"email": user["email"], "password": "Wrong123"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "nobody@example.com", "password": PASSWORD}).status_code == 401


def test_me_requires_valid_token(client, register):
    user = register("student")
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/auth/me", headers={"Authorization": "Bearer garbage"}).status_code == 401
    me = client.get("/api/auth/me", headers=user["headers"])
    assert me.status_code == 200 and me.json()["email"] == user["email"]


def test_role_based_access(client, register, admin):
    student, owner = register("student"), register("owner")
    assert client.get("/api/admin/stats").status_code == 401
    assert client.get("/api/admin/stats", headers=student["headers"]).status_code == 403
    assert client.get("/api/admin/stats", headers=owner["headers"]).status_code == 403
    assert client.get("/api/admin/stats", headers=admin["headers"]).status_code == 200
    assert client.get("/api/owner/properties", headers=student["headers"]).status_code == 403
    assert client.get("/api/bookings/mine", headers=owner["headers"]).status_code == 403


def test_suspended_user_cannot_login_or_use_token(client, register, admin):
    student = register("student")
    r = client.patch(f"/api/admin/users/{student['user']['id']}", json={"is_active": False}, headers=admin["headers"])
    assert r.status_code == 200
    assert client.get("/api/auth/me", headers=student["headers"]).status_code == 401
    assert client.post("/api/auth/login", json={"email": student["email"], "password": PASSWORD}).status_code == 403


def test_update_profile_and_change_password(client, register):
    user = register("student")
    r = client.patch("/api/users/me", json={"full_name": "New Name", "phone": "9123456789"}, headers=user["headers"])
    assert r.status_code == 200 and r.json()["full_name"] == "New Name"

    bad = client.post("/api/users/me/password", json={"current_password": "Nope1234", "new_password": "Another123"}, headers=user["headers"])
    assert bad.status_code == 400
    ok = client.post("/api/users/me/password", json={"current_password": PASSWORD, "new_password": "Another123"}, headers=user["headers"])
    assert ok.status_code == 204
    assert client.post("/api/auth/login", json={"email": user["email"], "password": "Another123"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": user["email"], "password": PASSWORD}).status_code == 401
