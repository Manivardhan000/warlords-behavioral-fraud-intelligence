def test_customer_cannot_access_staff_surfaces(as_customer):
    for path in (
        "/api/employee/overview",
        "/api/employee/transactions",
        "/api/employee/cases",
        "/api/employee/customers",
        "/api/admin/overview",
        "/api/admin/users",
        "/api/risk/policy",
        "/api/ai/agents/status",
    ):
        assert as_customer.get(path).status_code == 403, path


def test_employee_cannot_access_admin_surfaces(as_employee):
    for path in ("/api/admin/overview", "/api/admin/users", "/api/admin/audit", "/api/admin/risk-policies"):
        assert as_employee.get(path).status_code == 403, path


def test_employee_cannot_use_customer_surfaces(as_employee):
    assert as_employee.get("/api/customer/profile").status_code == 403
    assert as_employee.get("/api/customer/transactions").status_code == 403


def test_customer_transaction_scope_and_hidden_internals(client, as_customer):
    own = as_customer.get("/api/customer/transactions?page_size=100")
    assert own.status_code == 200
    items = own.json()["items"]
    assert items, "seed data should include customer transactions"
    own_accounts = {
        account["account_number"] for account in as_customer.get("/api/customer/profile").json()["accounts"]
    }
    for item in items:
        assert item.get("risk_score") is None
        assert "assessment" not in item
        assert "scenario_tag" not in item
    profile = as_customer.get("/api/customer/profile").json()
    assert profile["accounts"][0]["account_number"] in own_accounts

    # Another customer sees a disjoint set of transactions.
    from tests.conftest import login

    assert login(client, "customer02", "User@456", "customer").status_code == 200
    other = client.get("/api/customer/transactions?page_size=100")
    assert other.status_code == 200
    other_ids = {item["id"] for item in other.json()["items"]}
    own_ids = {item["id"] for item in items}
    assert own_ids.isdisjoint(other_ids)


def test_customer_cannot_report_other_customers_transaction(client, db):
    from app.models import BankAccount, Transaction
    from sqlalchemy import select

    from tests.conftest import login

    other_txn = db.scalar(
        select(Transaction)
        .join(BankAccount, BankAccount.id == Transaction.account_id)
        .where(BankAccount.customer_profile_id == 2)
        .limit(1)
    )
    assert other_txn is not None
    assert login(client, "customer01", "User@123", "customer").status_code == 200
    response = client.post(
        "/api/customer/report-unauthorized",
        json={"transaction_id": other_txn.id, "reason": "Not mine"},
    )
    assert response.status_code == 404


def test_admin_can_read_operational_surfaces(as_admin):
    assert as_admin.get("/api/admin/overview").status_code == 200
    assert as_admin.get("/api/admin/users").status_code == 200
    assert as_admin.get("/api/admin/audit").status_code == 200
    assert as_admin.get("/api/ai/agents/status").status_code == 200
