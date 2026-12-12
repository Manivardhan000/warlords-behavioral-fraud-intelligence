from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

FEATURE_KEYS = {"frequency", "amount", "count", "cumulative", "beneficiary", "time"}


class LoginRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=1, max_length=128)
    portal: Literal["admin", "employee", "manager", "customer"] | None = None


class NewBeneficiary(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    account_number: str = Field(min_length=6, max_length=40)
    bank_name: str = Field(default="Warlords Bank", max_length=96)


class TransferCreate(BaseModel):
    amount: float = Field(gt=0, le=5_000_000)
    beneficiary_id: int | None = None
    new_beneficiary: NewBeneficiary | None = None
    description: str = Field(default="", max_length=140)

    @field_validator("amount")
    @classmethod
    def round_amount(cls, value: float) -> float:
        return round(value, 2)


class ReportUnauthorized(BaseModel):
    transaction_id: int
    reason: str = Field(min_length=5, max_length=500)


class BeneficiaryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    account_number: str = Field(min_length=6, max_length=40)
    bank_name: str = Field(default="Warlords Bank", max_length=96)
    nickname: str = Field(default="", max_length=64)


class CaseCreate(BaseModel):
    transaction_id: int
    reason: str = Field(default="Manual review", max_length=500)


class CaseAssign(BaseModel):
    employee_id: int


class CaseNoteCreate(BaseModel):
    note: str = Field(min_length=2, max_length=4000)


class CaseReview(BaseModel):
    decision: Literal["allow", "reject"]
    reason: str = Field(min_length=3, max_length=1000)


class CaseEscalate(BaseModel):
    reason: str = Field(min_length=3, max_length=1000)


class ManagerDecision(BaseModel):
    decision: Literal["accept", "decline", "investigate"]
    reason: str = Field(min_length=3, max_length=1000)


class VerificationRequest(BaseModel):
    reason: str = Field(default="", max_length=500)


class VerificationRespond(BaseModel):
    verification_id: int
    approved: bool
    note: str = Field(default="", max_length=500)


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9._-]+$")
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=128)
    email: str = Field(default="", max_length=160)
    role: Literal["admin", "employee", "customer"]
    initial_deposit: float = Field(default=100000, ge=0, le=10_000_000)


class UserPatch(BaseModel):
    is_active: bool | None = None
    full_name: str | None = Field(default=None, min_length=2, max_length=128)
    password: str | None = Field(default=None, min_length=8, max_length=128)
    reason: str = Field(default="Administrative update", max_length=500)


class PolicyUpdate(BaseModel):
    weights: dict[str, float]
    thresholds: dict[str, float]
    rules: dict[str, float]
    reason: str = Field(min_length=5, max_length=500)

    @field_validator("weights")
    @classmethod
    def validate_weights(cls, value: dict[str, float]) -> dict[str, float]:
        if set(value.keys()) != FEATURE_KEYS:
            raise ValueError(f"weights must contain exactly {sorted(FEATURE_KEYS)}")
        if any(v < 0 or v > 1 for v in value.values()):
            raise ValueError("each weight must be between 0 and 1")
        total = sum(value.values())
        if abs(total - 1.0) > 0.02:
            raise ValueError("weights must sum to approximately 1.0")
        return value

    @field_validator("thresholds")
    @classmethod
    def validate_thresholds(cls, value: dict[str, float]) -> dict[str, float]:
        low = value.get("low")
        medium = value.get("medium")
        high = value.get("high")
        if low is None or medium is None or high is None:
            raise ValueError("thresholds require low, medium and high")
        if not (0 <= low < medium < high < 100):
            raise ValueError("thresholds must satisfy 0 <= low < medium < high < 100")
        return value


class AssessRequest(BaseModel):
    transaction_id: int


class DemoResetRequest(BaseModel):
    confirm: str
