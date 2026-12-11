from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    description: Mapped[str] = mapped_column(String(255), default="")
    permissions: Mapped[list] = mapped_column(JSON, default=list)

    users: Mapped[list["User"]] = relationship(back_populates="role")


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(128))
    email: Mapped[str] = mapped_column(String(160), default="")
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"), index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    synthetic: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    role: Mapped[Role] = relationship(back_populates="users", lazy="joined")
    customer_profile: Mapped["CustomerProfile | None"] = relationship(
        back_populates="user", uselist=False
    )


class CustomerProfile(Base):
    __tablename__ = "customer_profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True, index=True)
    customer_ref: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    phone: Mapped[str] = mapped_column(String(32), default="")
    city: Mapped[str] = mapped_column(String(64), default="")
    occupation: Mapped[str] = mapped_column(String(96), default="")
    segment: Mapped[str] = mapped_column(String(32), default="retail")
    risk_tier: Mapped[str] = mapped_column(String(16), default="standard")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    user: Mapped[User] = relationship(back_populates="customer_profile")
    accounts: Mapped[list["BankAccount"]] = relationship(back_populates="customer")
    beneficiaries: Mapped[list["Beneficiary"]] = relationship(back_populates="customer")
    behavioral_profile: Mapped["BehavioralProfile | None"] = relationship(
        back_populates="customer", uselist=False
    )


class BankAccount(Base):
    __tablename__ = "bank_accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_profile_id: Mapped[int] = mapped_column(
        ForeignKey("customer_profiles.id"), index=True
    )
    account_number: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    account_type: Mapped[str] = mapped_column(String(32), default="savings")
    currency: Mapped[str] = mapped_column(String(8), default="INR")
    balance: Mapped[float] = mapped_column(Numeric(16, 2), default=0)
    status: Mapped[str] = mapped_column(String(16), default="active")
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    customer: Mapped[CustomerProfile] = relationship(back_populates="accounts")
    transactions: Mapped[list["Transaction"]] = relationship(back_populates="account")


class Beneficiary(Base):
    __tablename__ = "beneficiaries"
    __table_args__ = (
        UniqueConstraint("customer_profile_id", "account_number", name="uq_beneficiary_customer_account"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_profile_id: Mapped[int] = mapped_column(
        ForeignKey("customer_profiles.id"), index=True
    )
    name: Mapped[str] = mapped_column(String(128))
    account_number: Mapped[str] = mapped_column(String(40), index=True)
    bank_name: Mapped[str] = mapped_column(String(96), default="Warlords Bank")
    nickname: Mapped[str] = mapped_column(String(64), default="")
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    trust_level: Mapped[str] = mapped_column(String(16), default="new")
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True)

    customer: Mapped[CustomerProfile] = relationship(back_populates="beneficiaries")


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        Index("ix_transactions_account_time", "account_id", "occurred_at"),
        Index("ix_transactions_status_time", "status", "occurred_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    reference: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("bank_accounts.id"), index=True)
    beneficiary_id: Mapped[int | None] = mapped_column(
        ForeignKey("beneficiaries.id"), nullable=True, index=True
    )
    direction: Mapped[str] = mapped_column(String(8), default="debit")  # debit | credit
    amount: Mapped[float] = mapped_column(Numeric(16, 2))
    currency: Mapped[str] = mapped_column(String(8), default="INR")
    channel: Mapped[str] = mapped_column(String(16), default="mobile")
    status: Mapped[str] = mapped_column(String(16), default="completed", index=True)
    description: Mapped[str] = mapped_column(String(255), default="")
    counterparty_name: Mapped[str] = mapped_column(String(128), default="")
    counterparty_account: Mapped[str] = mapped_column(String(40), default="", index=True)
    device_id: Mapped[str] = mapped_column(String(64), default="", index=True)
    ip_address: Mapped[str] = mapped_column(String(64), default="", index=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True, default=utcnow)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    scenario_tag: Mapped[str] = mapped_column(String(48), default="normal", index=True)
    is_synthetic: Mapped[bool] = mapped_column(Boolean, default=True)

    account: Mapped[BankAccount] = relationship(back_populates="transactions")
    beneficiary: Mapped[Beneficiary | None] = relationship()
    assessment: Mapped["RiskAssessment | None"] = relationship(
        back_populates="transaction", uselist=False
    )
    fraud_case: Mapped["FraudCase | None"] = relationship(
        back_populates="transaction", uselist=False
    )


class BehavioralProfile(Base):
    __tablename__ = "behavioural_profiles"

    id: Mapped[int] = mapped_column(primary_key=True)
    customer_profile_id: Mapped[int] = mapped_column(
        ForeignKey("customer_profiles.id"), unique=True, index=True
    )
    median_amount: Mapped[float] = mapped_column(Float, default=0)
    mean_amount: Mapped[float] = mapped_column(Float, default=0)
    p95_amount: Mapped[float] = mapped_column(Float, default=0)
    robust_scale: Mapped[float] = mapped_column(Float, default=0)
    txn_per_hour: Mapped[float] = mapped_column(Float, default=0)
    txn_per_day: Mapped[float] = mapped_column(Float, default=0)
    median_interval_minutes: Mapped[float] = mapped_column(Float, default=0)
    hourly_spending_p95: Mapped[float] = mapped_column(Float, default=0)
    daily_spending_p95: Mapped[float] = mapped_column(Float, default=0)
    typical_hours: Mapped[list] = mapped_column(JSON, default=list)
    hourly_histogram: Mapped[dict] = mapped_column(JSON, default=dict)
    known_beneficiaries: Mapped[list] = mapped_column(JSON, default=list)
    known_devices: Mapped[list] = mapped_column(JSON, default=list)
    sample_size: Mapped[int] = mapped_column(Integer, default=0)
    data_quality: Mapped[str] = mapped_column(String(16), default="insufficient")
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    customer: Mapped[CustomerProfile] = relationship(back_populates="behavioral_profile")


class RiskAssessment(Base):
    __tablename__ = "risk_assessments"

    id: Mapped[int] = mapped_column(primary_key=True)
    transaction_id: Mapped[int] = mapped_column(
        ForeignKey("transactions.id"), unique=True, index=True
    )
    risk_score: Mapped[float] = mapped_column(Float, default=0, index=True)
    classification: Mapped[str] = mapped_column(String(16), default="low", index=True)
    ml_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    ml_anomaly: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    network_score: Mapped[float] = mapped_column(Float, default=0)
    feature_scores: Mapped[dict] = mapped_column(JSON, default=dict)
    weights: Mapped[dict] = mapped_column(JSON, default=dict)
    explanations: Mapped[list] = mapped_column(JSON, default=list)
    baseline: Mapped[dict] = mapped_column(JSON, default=dict)
    confidence: Mapped[float] = mapped_column(Float, default=0.5)
    data_quality: Mapped[str] = mapped_column(String(16), default="limited")
    policy_version_id: Mapped[int | None] = mapped_column(
        ForeignKey("risk_policy_versions.id"), nullable=True
    )
    model_version_id: Mapped[int | None] = mapped_column(
        ForeignKey("model_versions.id"), nullable=True
    )
    engine_version: Mapped[str] = mapped_column(String(16), default="4.0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    transaction: Mapped[Transaction] = relationship(back_populates="assessment")
    evidence: Mapped[list["RiskEvidence"]] = relationship(
        back_populates="assessment", cascade="all, delete-orphan"
    )


class RiskEvidence(Base):
    __tablename__ = "risk_evidence"

    id: Mapped[int] = mapped_column(primary_key=True)
    risk_assessment_id: Mapped[int] = mapped_column(
        ForeignKey("risk_assessments.id"), index=True
    )
    code: Mapped[str] = mapped_column(String(64), index=True)
    label: Mapped[str] = mapped_column(String(160))
    detail: Mapped[str] = mapped_column(Text, default="")
    feature: Mapped[str] = mapped_column(String(48), default="")
    raw_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    baseline_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    normalized_score: Mapped[float] = mapped_column(Float, default=0)
    weight: Mapped[float] = mapped_column(Float, default=0)
    contribution: Mapped[float] = mapped_column(Float, default=0)
    severity: Mapped[str] = mapped_column(String(16), default="info")

    assessment: Mapped[RiskAssessment] = relationship(back_populates="evidence")


class FraudCase(Base):
    __tablename__ = "fraud_cases"
    __table_args__ = (Index("ix_cases_status_priority", "status", "priority"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    case_ref: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    transaction_id: Mapped[int] = mapped_column(
        ForeignKey("transactions.id"), unique=True, index=True
    )
    customer_profile_id: Mapped[int] = mapped_column(
        ForeignKey("customer_profiles.id"), index=True
    )
    status: Mapped[str] = mapped_column(String(24), default="open", index=True)
    priority: Mapped[str] = mapped_column(String(16), default="medium")
    risk_score: Mapped[float] = mapped_column(Float, default=0)
    assigned_to: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    resolution: Mapped[str | None] = mapped_column(String(24), nullable=True)
    resolution_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    customer_facing_reason: Mapped[str] = mapped_column(String(255), default="")
    source: Mapped[str] = mapped_column(String(24), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    transaction: Mapped[Transaction] = relationship(back_populates="fraud_case")
    notes: Mapped[list["InvestigationNote"]] = relationship(
        back_populates="case", cascade="all, delete-orphan"
    )
    assignments: Mapped[list["CaseAssignment"]] = relationship(
        back_populates="case", cascade="all, delete-orphan"
    )
    verifications: Mapped[list["CustomerVerification"]] = relationship(
        back_populates="case", cascade="all, delete-orphan"
    )


class InvestigationNote(Base):
    __tablename__ = "investigation_notes"

    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("fraud_cases.id"), index=True)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    note: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    case: Mapped[FraudCase] = relationship(back_populates="notes")
    author: Mapped[User] = relationship()


class CaseAssignment(Base):
    __tablename__ = "case_assignments"

    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("fraud_cases.id"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    assigned_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    assigned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    active: Mapped[bool] = mapped_column(Boolean, default=True)

    case: Mapped[FraudCase] = relationship(back_populates="assignments")
    employee: Mapped[User] = relationship(foreign_keys=[employee_id])


class CustomerVerification(Base):
    __tablename__ = "customer_verifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("fraud_cases.id"), index=True)
    transaction_id: Mapped[int] = mapped_column(ForeignKey("transactions.id"), index=True)
    status: Mapped[str] = mapped_column(String(24), default="requested", index=True)
    method: Mapped[str] = mapped_column(String(32), default="in_app_confirmation")
    requested_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    customer_response: Mapped[str | None] = mapped_column(String(255), nullable=True)
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    case: Mapped[FraudCase] = relationship(back_populates="verifications")


class AgentExecution(Base):
    __tablename__ = "agent_executions"
    __table_args__ = (Index("ix_agent_exec_txn_agent", "transaction_id", "agent_name"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), index=True)
    transaction_id: Mapped[int] = mapped_column(ForeignKey("transactions.id"), index=True)
    agent_name: Mapped[str] = mapped_column(String(48), index=True)
    sequence: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16), default="queued")
    attempt: Mapped[int] = mapped_column(Integer, default=1)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_ms: Mapped[float] = mapped_column(Float, default=0)
    input_summary: Mapped[dict] = mapped_column(JSON, default=dict)
    output: Mapped[dict] = mapped_column(JSON, default=dict)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class AgentFinding(Base):
    __tablename__ = "agent_findings"

    id: Mapped[int] = mapped_column(primary_key=True)
    execution_id: Mapped[int] = mapped_column(ForeignKey("agent_executions.id"), index=True)
    agent_name: Mapped[str] = mapped_column(String(48), index=True)
    finding_type: Mapped[str] = mapped_column(String(48), default="observation")
    summary: Mapped[str] = mapped_column(Text)
    score: Mapped[float] = mapped_column(Float, default=0)
    confidence: Mapped[float] = mapped_column(Float, default=0.5)
    evidence: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    execution: Mapped[AgentExecution] = relationship()


class ModelVersion(Base):
    __tablename__ = "model_versions"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(64), index=True)
    version: Mapped[str] = mapped_column(String(24))
    algorithm: Mapped[str] = mapped_column(String(48), default="IsolationForest")
    params: Mapped[dict] = mapped_column(JSON, default=dict)
    metrics: Mapped[dict] = mapped_column(JSON, default=dict)
    training_rows: Mapped[int] = mapped_column(Integer, default=0)
    artifact_path: Mapped[str] = mapped_column(String(255), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    trained_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    notes: Mapped[str] = mapped_column(Text, default="")

    __table_args__ = (UniqueConstraint("name", "version", name="uq_model_name_version"),)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_created", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    actor_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    actor_username: Mapped[str] = mapped_column(String(64), default="system")
    actor_role: Mapped[str] = mapped_column(String(32), default="system")
    action: Mapped[str] = mapped_column(String(64), index=True)
    entity_type: Mapped[str] = mapped_column(String(48), default="")
    entity_id: Mapped[str] = mapped_column(String(48), default="")
    before: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    after: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    reason: Mapped[str] = mapped_column(Text, default="")
    ip_address: Mapped[str] = mapped_column(String(64), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class RiskPolicyVersion(Base):
    __tablename__ = "risk_policy_versions"

    id: Mapped[int] = mapped_column(primary_key=True)
    version: Mapped[int] = mapped_column(Integer, unique=True, index=True)
    weights: Mapped[dict] = mapped_column(JSON)
    thresholds: Mapped[dict] = mapped_column(JSON)
    rules: Mapped[dict] = mapped_column(JSON)
    reason: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
