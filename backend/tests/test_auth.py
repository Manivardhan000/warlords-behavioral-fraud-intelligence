import pytest

from tests.conftest import login


@pytest.mark.parametrize(
    ("username", "password", "portal", "role"),
    [
        ("admin", "Admin@123", "admin", "admin"),
        ("employee01", "Bank@123", "employee", "employee"),
        ("customer01", "User@123", "customer", "customer"),
    ],
)
def test_valid_logins_per_portal(client, username, password, portal, role):
    response = login(client, username, password, portal)
    assert response.status_code == 200
    body = response.json()
    assert body["role"] == role
    assert body["portal"] == role
    assert "password" not in body and "password_hash" not in body
    set_cookie = response.headers.get("set-cookie", "")
    assert "warlords_session=" in set_cookie
    assert "HttpOnly" in set_cookie

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["username"] == username


def test_wrong_password_rejected(client):
    response = login(client, "employee01", "wrong-password", "employee")
    assert response.status_code == 401
    assert "Invalid username or password" in response.json()["detail"]


def test_wrong_portal_rejected(client):
    response = login(client, "customer01", "User@123", "admin")
    assert response.status_code == 403


def test_logout_clears_session(client):
    assert login(client, "employee01", "Bank@123", "employee").status_code == 200
    assert client.get("/api/auth/me").status_code == 200
    assert client.post("/api/auth/logout").status_code == 200
    assert client.get("/api/auth/me").status_code == 401


def test_unauthenticated_requests_are_rejected(client):
    client.cookies.clear()
    for path in ("/api/auth/me", "/api/employee/overview", "/api/admin/overview", "/api/customer/profile"):
        assert client.get(path).status_code == 401, path


def test_login_rate_limiter(client):
    statuses = [
        login(client, "ghost_user", "bad-password", "customer").status_code
        for _ in range(11)
    ]
    assert statuses[0] == 401
    assert statuses[-1] == 429
