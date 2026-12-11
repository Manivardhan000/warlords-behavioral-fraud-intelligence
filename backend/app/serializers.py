from __future__ import annotations

from datetime import datetime, timezone

from app.models import (
    BankAccount,
    Beneficiary,
    CustomerProfile,
    FraudCase,
    RiskAssessment,
    Transaction,
    User,
)


def iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


def user_out(user: User) -> dict:
    return {
        "id": user.id,
        "username": user.username,
        "full_name": user.full_name,
        "email": user.email,
        "role": user.role.name,
        "is_active": user.is_active,
        "synthetic": user.synthetic,
        "created_at": iso(user.created_at),
        "last_login_at": iso(user.last_login_at),
    }


def account_out(account: BankAccount) -> dict:
    return {
        "id": account.id,
        "account_number": account.account_number,
        "account_type": account.account_type,
        "currency": account.currency,
        "balance": float(account.balance),
        "status": account.status,
        "opened_at": iso(account.opened_at),
    }


def beneficiary_out(beneficiary: Beneficiary) -> dict:
    return {
        "id": beneficiary.id,
        "name": beneficiary.name,
        "account_number": beneficiary.account_number,
        "bank_name": beneficiary.bank_name,
        "nickname": beneficiary.nickname,
        "trust_level": beneficiary.trust_level,
        "first_seen_at": iso(beneficiary.first_seen_at),
    }


def customer_out(profile: CustomerProfile, *, include_accounts: bool = True) -> dict:
    data = {
        "id": profile.id,
        "customer_ref": profile.customer_ref,
        "name": profile.user.full_name,
        "email": profile.user.email,
        "phone": profile.phone,
        "city": profile.city,
        "occupation": profile.occupation,
        "segment": profile.segment,
        "risk_tier": profile.risk_tier,
        "is_active": profile.user.is_active,
        "created_at": iso(profile.created_at),
    }
    if include_accounts:
        data["accounts"] = [account_out(a) for a in profile.accounts]
    return data


def transaction_out(
    txn: Transaction,
    assessment: RiskAssessment | None = None,
    *,
    include_customer: bool = False,
    customer_facing: bool = False,
) -> dict:
    data = {
        "id": txn.id,
        "reference": txn.reference,
        "direction": txn.direction,
        "amount": float(txn.amount),
        "currency": txn.currency,
        "channel": txn.channel,
        "status": txn.status,
        "description": txn.description,
        "counterparty_name": txn.counterparty_name,
        "counterparty_account": txn.counterparty_account,
        "device_id": txn.device_id,
        "ip_address": txn.ip_address,
        "occurred_at": iso(txn.occurred_at),
        "created_at": iso(txn.created_at),
        "scenario_tag": txn.scenario_tag,
        "synthetic": txn.is_synthetic,
        "account_id": txn.account_id,
    }
    if customer_facing:
        for internal in ("scenario_tag", "synthetic", "device_id", "ip_address", "account_id"):
            data.pop(internal, None)
    if assessment is not None and customer_facing:
        data["under_review"] = assessment.classification in ("high", "critical")
    elif assessment is not None:
        data["risk"] = {
            "score": assessment.risk_score,
            "classification": assessment.classification,
            "network_score": assessment.network_score,
            "ml_score": assessment.ml_score,
            "data_quality": assessment.data_quality,
            "updated_at": iso(assessment.updated_at),
        }
    if include_customer and txn.account and txn.account.customer:
        data["customer"] = {
            "id": txn.account.customer.id,
            "customer_ref": txn.account.customer.customer_ref,
            "name": txn.account.customer.user.full_name,
            "account_number": txn.account.account_number,
        }
    return data


def case_out(case: FraudCase, *, include_transaction: bool = False) -> dict:
    data = {
        "id": case.id,
        "case_ref": case.case_ref,
        "status": case.status,
        "priority": case.priority,
        "risk_score": case.risk_score,
        "assigned_to": case.assigned_to,
        "resolution": case.resolution,
        "resolution_reason": case.resolution_reason,
        "customer_facing_reason": case.customer_facing_reason,
        "source": case.source,
        "created_at": iso(case.created_at),
        "updated_at": iso(case.updated_at),
        "resolved_at": iso(case.resolved_at),
        "transaction_id": case.transaction_id,
        "customer": {
            "id": case.transaction.account.customer.id,
            "customer_ref": case.transaction.account.customer.customer_ref,
            "name": case.transaction.account.customer.user.full_name,
        }
        if case.transaction and case.transaction.account and case.transaction.account.customer
        else None,
    }
    if include_transaction and case.transaction is not None:
        data["transaction"] = transaction_out(case.transaction)
    return data
