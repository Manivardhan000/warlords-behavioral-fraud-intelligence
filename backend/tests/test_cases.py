from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.models import BankAccount, CustomerProfile, FraudCase, Transaction, User


def _case_list(client):
    response = client.get("/api/employee/cases?page_size=50")
    assert response.status_code == 200
    return response.json()["items"]


def _unused_customer_txn(db, username: str) -> Transaction:
    return db.scalar(
        select(Transaction)
        .join(BankAccount, BankAccount.id == Transaction.account_id)
        .join(CustomerProfile, CustomerProfile.id == BankAccount.customer_profile_id)
        .join(User, User.id == CustomerProfile.user_id)
        .outerjoin(FraudCase, FraudCase.transaction_id == Transaction.id)
        .where(
            User.username == username,
            FraudCase.id.is_(None),
            Transaction.status == "completed",
            Transaction.occurred_at >= datetime.now(timezone.utc) - timedelta(days=30),
        )
        .order_by(Transaction.id.desc())
        .limit(1)
    )


def test_employee_case_workflow(as_employee):
    items = _case_list(as_employee)
    assert items
    case = next(item for item in items if item["status"] == "open")
    case_id = case["id"]

    me = as_employee.get("/api/auth/me").json()
    assigned = as_employee.post(f"/api/employee/cases/{case_id}/assign", json={"employee_id": me["id"]})
    assert assigned.status_code == 200

    note = as_employee.post(
        f"/api/employee/cases/{case_id}/notes",
        json={"note": "Reviewed customer history and device fingerprint."},
    )
    assert note.status_code == 200
    assert note.json()["note"].startswith("Reviewed customer history")

    escalated = as_employee.post(
        f"/api/employee/cases/{case_id}/escalate",
        json={"reason": "Pattern matches a known mule network."},
    )
    assert escalated.status_code == 200
    assert escalated.json()["status"] == "escalated"

    detail = as_employee.get(f"/api/employee/cases/{case_id}").json()
    assert detail["case"]["status"] == "escalated"
    assert len(detail["agents"]) >= 5
    assert any(n["note"].startswith("Reviewed customer history") for n in detail["notes"])

    reviewed = as_employee.post(
        f"/api/employee/cases/{case_id}/review",
        json={"decision": "allow", "reason": "Customer confirmed and documents verified."},
    )
    assert reviewed.status_code == 200
    assert reviewed.json()["case"]["status"] == "resolved"

    again = as_employee.post(
        f"/api/employee/cases/{case_id}/review",
        json={"decision": "allow", "reason": "Duplicate review attempt."},
    )
    assert again.status_code == 409


def test_manual_case_and_customer_verification(client, db):
    from tests.conftest import login

    txn = _unused_customer_txn(db, "customer01")
    assert txn is not None
    assert login(client, "employee01", "Bank@123", "employee").status_code == 200

    created = client.post(
        "/api/employee/cases",
        json={"transaction_id": txn.id, "reason": "Manual review requested by analyst"},
    )
    assert created.status_code == 201
    case_id = created.json()["id"]

    requested = client.post(
        f"/api/employee/cases/{case_id}/request-verification",
        json={"reason": "Confirm this transfer with the customer"},
    )
    assert requested.status_code == 200
    verification_id = requested.json()["verification_id"]

    assert login(client, "customer01", "User@123", "customer").status_code == 200
    listed = client.get("/api/customer/verifications")
    assert listed.status_code == 200
    assert any(item["id"] == verification_id for item in listed.json()["items"])

    responded = client.post(
        "/api/customer/verifications/respond",
        json={"verification_id": verification_id, "approved": True, "note": "I made this transfer."},
    )
    assert responded.status_code == 200
    assert responded.json()["status"] == "completed"

    assert login(client, "employee01", "Bank@123", "employee").status_code == 200
    detail = client.get(f"/api/employee/cases/{case_id}").json()
    assert detail["case"]["status"] == "in_review"
    assert any(v["status"] == "completed" for v in detail["verifications"])


def test_customer_can_report_unauthorized_transaction(client, db):
    from tests.conftest import login

    txn = _unused_customer_txn(db, "customer01")
    assert txn is not None
    assert login(client, "customer01", "User@123", "customer").status_code == 200

    response = client.post(
        "/api/customer/report-unauthorized",
        json={"transaction_id": txn.id, "reason": "I do not recognise this payment"},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["case_ref"].startswith("CASE-")

    duplicate = client.post(
        "/api/customer/report-unauthorized",
        json={"transaction_id": txn.id, "reason": "Reporting again"},
    )
    assert duplicate.status_code == 409

    alerts = client.get("/api/customer/alerts")
    assert alerts.status_code == 200
    assert any(
        item["id"] == txn.id and item["status"] == "reported" for item in alerts.json()["items"]
    )


def test_employee_reports_and_csv(as_employee):
    summary = as_employee.get("/api/employee/reports/summary?days=60")
    assert summary.status_code == 200
    body = summary.json()
    assert body["assessed"] > 0
    assert set(body["classification"]) == {"low", "medium", "high", "critical"}

    export = as_employee.get("/api/employee/reports/export?days=120")
    assert export.status_code == 200
    assert "text/csv" in export.headers["content-type"]
    lines = export.text.strip().splitlines()
    assert lines[0].startswith("reference,occurred_at")
    assert len(lines) > 5
