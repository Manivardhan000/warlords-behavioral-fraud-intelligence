from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        protected_namespaces=("settings_",),
    )

    app_name: str = "Warlords Behavioral Fraud Intelligence"
    environment: str = "development"
    database_url: str = "sqlite:///./warlords.db"

    jwt_secret: str = "dev-only-change-me-warlords-jwt-secret"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 480
    cookie_name: str = "warlords_session"
    cookie_secure: bool = False
    cookie_samesite: str = "lax"
    cookie_domain: str | None = None

    frontend_origin: str = "http://localhost:3000"
    allowed_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    login_rate_limit_attempts: int = 10
    login_rate_limit_window_seconds: int = 300

    default_weights: dict = {
        "frequency": 0.25,
        "amount": 0.20,
        "count": 0.20,
        "cumulative": 0.15,
        "beneficiary": 0.10,
        "time": 0.10,
    }
    default_thresholds: dict = {"low": 35, "medium": 70, "high": 90}
    default_rules: dict = {
        "burst_floor": 78,
        "cumulative_floor": 72,
        "large_amount_floor": 78,
        "new_beneficiary_floor": 45,
        "ato_floor": 85,
        "ato_severe_floor": 92,
        "velocity_floor": 88,
        "network_boost_any": 8,
        "network_boost_70": 10,
        "network_boost_85": 15,
        "prior_fraud_boost": 6,
        "ml_boost": 5,
        "ml_boost_extreme": 8,
        "auto_case_threshold": 70,
        "network_case_threshold": 35,
        "auto_hold_threshold": 70,
    }

    llm_provider: str = "none"  # none | openai_compatible
    llm_base_url: str = "https://api.openai.com/v1"
    llm_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = 12.0

    agent_timeout_seconds: float = 20.0
    agent_max_retries: int = 1
    model_artifact_path: str = "artifacts/isoforest_v1.joblib"

    demo_reset_enabled: bool = True
    seed_on_startup: bool = True
    seed_background: bool = False
    seed: int = 42

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    @property
    def sqlalchemy_url(self) -> str:
        # Managed providers hand out bare postgresql:// URLs; psycopg 3 is the installed driver.
        if self.database_url.startswith("postgresql://"):
            return self.database_url.replace("postgresql://", "postgresql+psycopg://", 1)
        return self.database_url


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
