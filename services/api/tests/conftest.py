"""Shared pytest fixtures."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("API_HOST", "127.0.0.1")
os.environ.pop("API_TOKEN", None)
_default_data_dir = Path(__file__).parent / "_tmp_data"
os.environ["DATA_DIR"] = str(Path(os.environ.get("DATA_DIR") or _default_data_dir))

from app.config import clear_settings_cache  # noqa: E402
from app.import_store import get_import_store  # noqa: E402
from app.main import app  # noqa: E402
from app.search_service import pointsme_probe  # noqa: E402
from app.search_store import get_search_store  # noqa: E402
from app.watch_store import get_watch_store  # noqa: E402

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture(autouse=True)
def _reset_state():
    clear_settings_cache()
    get_search_store().clear()
    get_import_store().clear()
    get_watch_store().clear()
    pointsme_probe().invoked = False
    yield
    get_search_store().clear()
    get_import_store().clear()
    get_watch_store().clear()
    clear_settings_cache()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


@pytest.fixture
def fixtures_dir() -> Path:
    return FIXTURES
