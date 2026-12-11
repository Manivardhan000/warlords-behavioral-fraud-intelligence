from datetime import datetime, timezone

from sqlalchemy import select

from app.agents.orchestrator import AGENT_SEQUENCE, orchestrator
from app.models import AgentExecution, BankAccount, CustomerProfile, Transaction, User
from app.services import llm


def _customer_account(db, username: str) -> BankAccount:
    row = db.scalar(
        select(BankAccount)
        .join(CustomerProfile, CustomerProfile.id == BankAccount.customer_profile_id)
        .join(User, User.id == CustomerProfile.user_id)
        .where(User.username == username)
    )
    assert row is not None
    return row


def _new_transaction(db, account: BankAccount, amount: float = 950, tag: str = "test") -> Transaction:
    beneficiary = account.customer.beneficiaries[0]
    txn = Transaction(
        reference=f"TXN-TEST-{datetime.now(timezone.utc).timestamp()}",
        account_id=account.id,
        beneficiary_id=beneficiary.id,
        amount=amount,
        status="pending",
        occurred_at=datetime.now(timezone.utc),
        counterparty_name=beneficiary.name,
        counterparty_account=beneficiary.account_number,
        device_id="DEV-TEST-AGENT",
        ip_address="10.20.30.40",
        scenario_tag=tag,
    )
    db.add(txn)
    db.flush()
    return txn


def test_orchestrator_runs_all_agents_in_order_and_dedupes(db):
    account = _customer_account(db, "customer01")
    txn = _new_transaction(db, account)
    db.commit()

    first = orchestrator.run(db, txn)
    db.commit()
    assert first["cached"] is False
    names = [agent["agent_name"] for agent in first["agents"]]
    assert names == [cls().name for cls in AGENT_SEQUENCE]
    assert len(names) == 5
    assert all(agent["status"] == "completed" for agent in first["agents"])
    assert first["risk"] is not None and 0 <= first["risk"]["risk_score"] <= 100
    assert first["risk"]["evidence"]

    cached = orchestrator.run(db, txn)
    assert cached["cached"] is True
    assert cached["run_id"] == first["run_id"]

    forced = orchestrator.run(db, txn, force=True)
    db.commit()
    assert forced["cached"] is False
    assert forced["run_id"] != first["run_id"]

    executions = list(
        db.scalars(select(AgentExecution).where(AgentExecution.transaction_id == txn.id))
    )
    assert len(executions) == 10
    assert {e.run_id for e in executions} == {first["run_id"], forced["run_id"]}


def test_investigation_endpoint_returns_trace(as_employee, db):
    account = _customer_account(db, "customer01")
    txn = _new_transaction(db, account, amount=780, tag="test_endpoint")
    db.commit()
    result = orchestrator.run(db, txn)
    db.commit()

    response = as_employee.get(f"/api/ai/investigations/{result['run_id']}")
    assert response.status_code == 200
    body = response.json()
    assert body["run_id"] == result["run_id"]
    assert len(body["agents"]) == 5
    assert body["assessment"]["evidence"]

    status = as_employee.get("/api/ai/agents/status").json()
    assert len(status["agents"]) == 5
    assert status["llm"]["configured"] is False
    assert all(agent["executions_24h"] >= 1 for agent in status["agents"])


def test_llm_is_optional_and_fails_closed():
    assert llm.available() is False
    narrative = llm.generate_investigation_narrative({"transaction": "synthetic"})
    assert narrative["available"] is False
    assert "reason" in narrative
