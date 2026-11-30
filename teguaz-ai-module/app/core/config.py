from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Resolve the repo root once at import time so relative paths always work
# regardless of the CWD when uvicorn is launched.
_REPO_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "Teguzh AI Module"
    environment: str = "development"
    api_v1_prefix: str = "/api/v1"
    log_level: str = "INFO"

    # API key for internal service-to-service auth (teguaz-TS → ai-module).
    # Must be set in production. Leave empty to disable auth in development.
    api_key: str = ""

    # Server
    host: str = "0.0.0.0"
    port: int = 8001
    workers: int = 2

    # Database — no default credentials; fail loudly if not configured
    database_url: str = Field(
        default="",
        description="PostgreSQL connection string. Required when ENABLE_SAMPLE_DATA=false.",
    )

    # ML paths — stored as strings; resolved to absolute Paths via properties
    data_dir: str = "./data"
    model_store_path: str = "./app/ml/saved_models"

    sample_data_rows: int = 5000   # kept for legacy compat — new generator ignores this
    random_state: int = 42
    enable_sample_data: bool = True

    # Train/test split — 15 % held-out test set gives enough rows without
    # starving the trainer on the 21 900-row demand dataset.
    # (21 900 × 0.85 = 18 615 train, 3 285 test — well above minimum.)
    train_test_split: float = Field(default=0.15, ge=0.05, le=0.5)

    # ── Gemini (Google AI Studio) ───────────────────────────────────────
    # API key from Google AI Studio. Leave empty to disable AI insights
    # (the endpoint falls back to a structured summary).
    gemini_api_key: str = ""
    gemini_model: str = "gemini-flash-latest"
    gemini_max_tokens: int = 1024
    gemini_temperature: float = 0.3
    gemini_timeout: int = 60

    # CORS — comma-separated list of allowed origins
    allowed_origins: str = "http://localhost:5000,http://localhost:3000"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # ── Validators ──────────────────────────────────────────────────────

    @field_validator("database_url")
    @classmethod
    def _check_database_url(cls, v: str, info) -> str:  # noqa: N805
        # Only required when sample data is disabled
        # We can't cross-validate with enable_sample_data here easily in Pydantic v2
        # so we do a runtime check in the services that need it.
        return v

    # ── Computed properties ─────────────────────────────────────────────

    @property
    def resolved_data_dir(self) -> Path:
        p = Path(self.data_dir)
        return p if p.is_absolute() else (_REPO_ROOT / p).resolve()

    @property
    def resolved_model_store_path(self) -> Path:
        p = Path(self.model_store_path)
        return p if p.is_absolute() else (_REPO_ROOT / p).resolve()

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
