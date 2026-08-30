"""Strict environment validation for the local API."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: Literal["local", "test", "ci"] = "local"
    api_host: str = "127.0.0.1"
    api_port: int = Field(default=8791, ge=1, le=65535)
    api_token: str | None = None

    cors_origins: str = (
        "http://127.0.0.1:3000,http://localhost:3000,"
        "chrome-extension://*"
    )

    database_url: str = "postgresql+psycopg://afo:afo@127.0.0.1:5432/award_flight_overlay"
    redis_url: str = "redis://127.0.0.1:6379/0"
    data_dir: Path = Field(
        default=Path(".data"),
        description="Local directory for user-owned imports and watches",
    )

    providers_mock_enabled: bool = True
    providers_manual_import_enabled: bool = True
    providers_pointsme_enabled: bool = False
    providers_official_api_enabled: bool = False

    cpp_points_better_min: float = Field(default=1.5, ge=0)
    cpp_cash_better_max: float = Field(default=1.0, ge=0)

    @field_validator("api_host")
    @classmethod
    def reject_wildcard_default(cls, value: str) -> str:
        host = value.strip().lower()
        if host in {"0.0.0.0", "::", "[::]"}:
            raise ValueError(
                "API_HOST must not be a wildcard bind (0.0.0.0 / ::). "
                "Default is 127.0.0.1; non-loopback requires an explicit override and API_TOKEN."
            )
        return value.strip()

    @field_validator("api_token")
    @classmethod
    def empty_token_as_none(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed or None

    @model_validator(mode="after")
    def enforce_token_outside_loopback(self) -> Settings:
        host = self.api_host.lower()
        if host not in LOOPBACK_HOSTS and not self.api_token:
            raise ValueError(
                "API_TOKEN is required when API_HOST is not a loopback address "
                "(127.0.0.1 / localhost / ::1)."
            )
        if self.cpp_cash_better_max > self.cpp_points_better_min:
            raise ValueError("CPP_CASH_BETTER_MAX must be <= CPP_POINTS_BETTER_MIN")
        return self

    @property
    def is_loopback(self) -> bool:
        return self.api_host.lower() in LOOPBACK_HOSTS

    @property
    def cors_origin_list(self) -> list[str]:
        return [part.strip() for part in self.cors_origins.split(",") if part.strip()]

    def data_file(self, name: str) -> Path:
        return self.data_dir / name


@lru_cache
def get_settings() -> Settings:
    return Settings()


def clear_settings_cache() -> None:
    get_settings.cache_clear()
