from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from app.models import (
    BankAccount,
    Beneficiary,
    CustomerProfile,
    RiskAssessment,
    Role,
    Transaction,
    User,
)
from app.security import hash_password
from app.services.policy import classify, get_active_policy
from app.services.risk_engine import assess_transaction


def assessment_for(db, scenario: str) -> RiskAssessment:
    row = db.scalar(
        select(RiskAssessment)
        .join(Transaction, Transaction.id == RiskAssessment.transaction_id)
        .where(Transaction.scenario_tag == scenario)
    )
    assert row is not None, f"missing assessment for {scenario}"
    return row


SCENARIO_BANDS = {
    "normal_purchase": (0, 34.99),
    "normal_high_value": (0, 34.99),
    "large_unusual": (70, 100),
    "high_frequency": (70, 100),
    "same_amount_burst": (70, 100),
    "different_amount_burst": (70, 100),
    "new_beneficiary": (45, 100),
    "odd_hour": (70, 100),
    "cumulative_spend": (90, 100),
    "account_takeover": (90, 100),
    "shared_device": (30, 69.99),
    "mule_network": (30, 69.99),
}


@pytest.mark.parametrize(("scenario", "bounds"), SCENARIO_BANDS.items())
def test_seeded_scenario_scores(db, scenario, bounds):
    assessment = assessment_for(db, scenario)
    low, high = bounds
    assert low <= assessment.risk_score <= high, (scenario, assessment.risk_score)
    assert assessment.evidence, f"{scenario} should carry evidence rows"
    assert set(assessment.feature_scores) == {
        "frequency",
        "amount",
        "count",
        "cumulative",
        "beneficiary",
        "time",
    }


def test_scenarios_are_separable(db):
    normal = assessment_for(db, "normal_purchase").risk_score
    large = assessment_for(db, "large_unusual").risk_score
    benign_high_value = assessment_for(db, "normal_high_value").risk_score
    burst = assessment_for(db, "same_amount_burst").risk_score
    cumulative = assessment_for(db, "cumulative_spend").risk_score

    assert normal < large - 35
    assert benign_high_value < large - 35
    assert normal < burst - 40
    assert cumulative >= 90


def test_scores_are_explainable_and_bounded(db):
    policy = get_active_policy(db)
    for scenario in SCENARIO_BANDS:
        assessment = assessment_for(db, scenario)
        assert 0 <= assessment.risk_score <= 100
        assert assessment.weights and abs(sum(assessment.weights.values()) - 1.0) < 0.01
        contributions = sum(item["contribution"] for item in assessment.explanations)
        # Escalation floors may raise the final score above the additive contributions.
        assert contributions <= assessment.risk_score + 0.11
        for item in assessment.explanations:
            assert 0 <= item["score"] <= 1
            assert item["detail"]
        assert assessment.classification == classify(assessment.risk_score, policy["thresholds"])


def test_ml_is_supporting_only(db):
    for scenario in ("normal_high_value", "large_unusual", "cumulative_spend"):
        assessment = assessment_for(db, scenario)
        ml_only = (assessment.ml_score or 0)
        assert assessment.risk_score > 0
        assert assessment.risk_score != ml_only
        if assessment.ml_anomaly:
            ml_evidence = [e for e in assessment.evidence if e.code == "rule.ml_anomaly"]
            for evidence in ml_evidence:
                assert evidence.contribution <= 8


def test_threshold_boundaries():
    thresholds = {"low": 35, "medium": 70, "high": 90}
    assert classify(0, thresholds) == "low"
    assert classify(34.9, thresholds) == "low"
    assert classify(35, thresholds) == "medium"
    assert classify(69.9, thresholds) == "medium"
    assert classify(70, thresholds) == "high"
    assert classify(89.9, thresholds) == "high"
    assert classify(90, thresholds) == "critical"
    assert classify(100, thresholds) == "critical"


def test_cold_start_is_handled_conservatively(db):
    role = db.scalar(select(Role).where(Role.name == "customer"))
    user = User(
        username="coldstart_test",
        password_hash=hash_password("Cold@1234"),
        full_name="Cold Start Tester",
        role_id=role.id,
    )
    profile = CustomerProfile(user=user, customer_ref="CUST-COLD1", city="Pune", segment="retail")
    db.add_all([user, profile])
    db.flush()
    account = BankAccount(
        customer_profile_id=profile.id, account_number="WL-COLD-0001", balance=100000
    )
    beneficiary = Beneficiary(
        customer_profile_id=profile.id, name="Cold Payee", account_number="WL-COLD-PAYEE"
    )
    db.add_all([account, beneficiary])
    db.flush()
    txn = Transaction(
        reference="TXN-COLDSTART-1",
        account_id=account.id,
        beneficiary_id=beneficiary.id,
        amount=3200,
        status="pending",
        occurred_at=datetime.now(timezone.utc),
        counterparty_name=beneficiary.name,
        counterparty_account=beneficiary.account_number,
        device_id="DEV-COLD-1",
        ip_address="10.99.0.1",
    )
    db.add(txn)
    db.flush()

    result = assess_transaction(db, txn)
    db.commit()
    assessment = result["assessment"]
    assert assessment.data_quality in ("insufficient", "cold_start")
    assert assessment.classification in ("low", "medium")
    assert assessment.risk_score < 70
    assert assessment.baseline["sample_size"] == 0
    assert assessment.feature_scores["amount"]["contribution"] <= 11.5
    assert assessment.feature_scores["beneficiary"]["contribution"] <= 5.5
