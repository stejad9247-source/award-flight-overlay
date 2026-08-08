"""Health, config, and auth smoke tests."""

from __future__ import annotations

import os

import pytest
from fastapi.testclient import TestClient

# Ensure settings load with loopback defaults before importing app.
os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("API_HOST", "127.0.0.1")
os.environ.pop("API_TOKEN", None)

from app.config import Settings, clear_settings_cache  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def _reset_settings():
    clear_settings_cache()
    yield
    clear_settings_cache()


client = TestClient(app)


def test_health_ok():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "afo-api"
    assert body["bind_host"] == "127.0.0.1"
    assert body["auth_required"] is False
    assert body["providers"]["mock"] is True
    assert body["providers"]["pointsme"] is False


def test_settings_reject_wildcard_bind():
    with pytest.raises(ValueError, match="wildcard"):
        Settings(api_host="0.0.0.0")


def test_settings_require_token_off_loopback():
    with pytest.raises(ValueError, match="API_TOKEN"):
        Settings(api_host="192.168.1.10", api_token=None)


def test_settings_allow_non_loopback_with_token():
    s = Settings(api_host="192.168.1.10", api_token="test-token")
    assert s.api_token == "test-token"
    assert s.is_loopback is False
