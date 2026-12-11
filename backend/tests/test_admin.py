from tests.conftest import login


def test_admin_overview_and_policy(as_admin):
    overview = as_admin.get("/api/admin/overview")
    assert overview.status_code == 200
    body = overview.json()
    assert body["users"]["total"] >= 15
    assert body["transactions"]["total"] > 500
    assert body["model"]["version"] == "v1"
    assert body["model"]["metrics"]["precision"] > 0.5

    policy = as_admin.get("/api/admin/risk-policies")
    assert policy.status_code == 200
    active = policy.json()["active"]
    assert abs(sum(active["weights"].values()) - 1.0) < 0.01
    assert active["thresholds"] == {"low": 35, "medium": 70, "high": 90}


def test_policy_validation_rejects_invalid_weights(as_admin):
    response = as_admin.put(
        "/api/admin/risk-policies",
        json={
            "weights": {"frequency": 0.5, "amount": 0.5, "count": 0.5},
            "thresholds": {"low": 35, "medium": 70, "high": 90},
            "rules": {},
            "reason": "Invalid weights should be rejected",
        },
    )
    assert response.status_code == 422

    active = as_admin.get("/api/admin/risk-policies").json()["active"]
    bad_thresholds = as_admin.put(
        "/api/admin/risk-policies",
        json={
            "weights": active["weights"],
            "thresholds": {"low": 80, "medium": 60, "high": 90},
            "rules": active["rules"],
            "reason": "Thresholds must be ordered",
        },
    )
    assert bad_thresholds.status_code == 422


def test_admin_user_lifecycle(as_admin):
    created = as_admin.post(
        "/api/admin/users",
        json={
            "username": "analyst_new",
            "password": "Analyst@123",
            "full_name": "New Analyst",
            "role": "employee",
            "email": "analyst.new@warlords.bank",
        },
    )
    assert created.status_code == 201
    user_id = created.json()["id"]

    login(as_admin, "admin", "Admin@123", "admin")
    deactivated = as_admin.patch(
        f"/api/admin/users/{user_id}",
        json={"is_active": False, "reason": "Offboarded during test"},
    )
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False

    denied = login(as_admin, "analyst_new", "Analyst@123", "employee")
    assert denied.status_code == 403

    assert login(as_admin, "admin", "Admin@123", "admin").status_code == 200
    senior = as_admin.get("/api/auth/me").json()
    self_deactivate = as_admin.patch(
        f"/api/admin/users/{senior['id']}",
        json={"is_active": False, "reason": "Should be blocked"},
    )
    assert self_deactivate.status_code == 400


def test_audit_trail_captures_actions(as_admin):
    audit = as_admin.get("/api/admin/audit?page_size=100")
    assert audit.status_code == 200
    body = audit.json()
    assert body["total"] > 0
    actions = {item["action"] for item in body["items"]}
    assert "admin.user_created" in actions
    assert "admin.user_updated" in actions


def test_demo_reset_requires_confirmation(as_admin):
    rejected = as_admin.post("/api/admin/demo/reset", json={"confirm": "yes"})
    assert rejected.status_code == 400
    overview = as_admin.get("/api/admin/overview")
    assert overview.status_code == 200
