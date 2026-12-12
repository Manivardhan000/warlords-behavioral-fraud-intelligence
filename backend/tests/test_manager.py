from tests.conftest import login


def _manager(client):
    response = login(client, "manager01", "Manage@123", "manager")
    assert response.status_code == 200, response.text
    return client


def _employee(client):
    response = login(client, "employee01", "Bank@123", "employee")
    assert response.status_code == 200, response.text
    return client


def _open_case(client) -> int:
    items = client.get("/api/employee/cases?status=open&page_size=50").json()["items"]
    assert items, "expected at least one open case"
    return items[0]["id"]


def test_manager_receives_escalation_and_can_block_transfer(client):
    _employee(client)
    case_id = _open_case(client)
    reason = "Pattern matches a known mule network; please confirm before release."
    escalated = client.post(
        f"/api/employee/cases/{case_id}/escalate", json={"reason": reason}
    )
    assert escalated.status_code == 200
    assert escalated.json()["status"] == "escalated"

    _manager(client)
    notifications = client.get("/api/manager/notifications").json()
    assert notifications["count"] >= 1
    queued = next(item for item in notifications["items"] if item["id"] == case_id)
    assert queued["escalation"]["reason"] == reason
    assert queued["escalation"]["escalated_by"] == "Rahul Deshmukh"

    overview = client.get("/api/manager/overview").json()
    assert overview["pending_escalations"] >= 1

    detail = client.get(f"/api/manager/escalations/{case_id}")
    assert detail.status_code == 200
    body = detail.json()
    assert body["escalation"]["reason"] == reason
    why = body["why_flagged"]
    assert why["headline"]
    assert why["summary"].startswith("It was flagged because")
    assert why["reasons"], "expected plain-language reasons from the risk evidence"
    assert all(reason_item["detail"] for reason_item in why["reasons"])

    decided = client.post(
        f"/api/manager/escalations/{case_id}/decision",
        json={"decision": "accept", "reason": "Confirmed mule account. Block the transfer."},
    )
    assert decided.status_code == 200
    decided_body = decided.json()
    assert decided_body["case"]["status"] == "resolved"
    assert decided_body["transaction_status"] == "rejected"
    assert "blocked after manager review" in decided_body["customer_facing_reason"]

    repeated = client.post(
        f"/api/manager/escalations/{case_id}/decision",
        json={"decision": "decline", "reason": "Attempting to decide twice."},
    )
    assert repeated.status_code == 409


def test_manager_investigate_then_decline(client, db):
    from tests.test_cases import _unused_customer_txn

    _employee(client)
    txn = _unused_customer_txn(db, "customer02")
    assert txn is not None
    txn_id = txn.id
    created = client.post(
        "/api/employee/cases",
        json={"transaction_id": txn_id, "reason": "Manual escalation test"},
    )
    assert created.status_code == 201
    case_id = created.json()["id"]
    assert client.post(
        f"/api/employee/cases/{case_id}/escalate",
        json={"reason": "Escalating for manager judgement."},
    ).status_code == 200

    _manager(client)
    investigating = client.post(
        f"/api/manager/escalations/{case_id}/decision",
        json={"decision": "investigate", "reason": "I will call the customer myself."},
    )
    assert investigating.status_code == 200
    assert investigating.json()["case"]["status"] == "under_review"

    detail = client.get(f"/api/manager/escalations/{case_id}").json()
    assert detail["assignee"] and detail["assignee"]["name"] == "Kavita Rao"
    assert any(
        note["note"].startswith("Manager investigation")
        for note in detail["notes"]
    )

    released = client.post(
        f"/api/manager/escalations/{case_id}/decision",
        json={"decision": "decline", "reason": "Customer confirmed the beneficiary by phone."},
    )
    assert released.status_code == 200
    assert released.json()["case"]["status"] == "resolved"
    assert released.json()["transaction_status"] == "completed"


def test_manager_portal_rbac(client):
    _employee(client)
    assert client.get("/api/manager/notifications").status_code == 403
    assert client.get("/api/manager/overview").status_code == 403

    _manager(client)
    assert client.get("/api/employee/cases").status_code == 403
    assert client.get("/api/customer/profile").status_code == 403

    response = login(client, "manager01", "Manage@123", "employee")
    assert response.status_code == 403
