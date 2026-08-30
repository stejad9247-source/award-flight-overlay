"""On-demand watchlist — save a route window and check it when asked."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.import_store import get_import_store
from app.main import app
from app.search_service import MAX_FLEXIBLE_DATE_SPAN_DAYS
from app.watch_store import get_watch_store

client = TestClient(app)


@pytest.fixture(autouse=True)
def _clean_stores():
    get_import_store().clear()
    get_watch_store().clear()
    yield
    get_import_store().clear()
    get_watch_store().clear()


def _watch(**overrides) -> dict:
    body = {
        "origin": "JFK",
        "destination": "LAX",
        "start_date": "2026-09-16",
        "end_date": "2026-09-18",
        "cabin": "economy",
        "label": "JFK-LAX weekend",
    }
    body.update(overrides)
    return body


def test_create_list_get_and_delete_watch():
    created = client.post("/v1/watches", json=_watch()).json()
    assert created["origin"] == "JFK"
    assert created["destination"] == "LAX"
    assert created["cabin"] == "economy"
    assert created["label"] == "JFK-LAX weekend"
    assert created["last_checked_at"] is None

    listed = client.get("/v1/watches").json()
    assert len(listed["watches"]) == 1
    assert listed["watches"][0]["watch_id"] == created["watch_id"]

    one = client.get(f"/v1/watches/{created['watch_id']}").json()
    assert one["watch_id"] == created["watch_id"]

    remaining = client.delete(f"/v1/watches/{created['watch_id']}").json()
    assert remaining["watches"] == []
    assert client.get("/v1/watches").json()["watches"] == []


def test_missing_watch_is_404():
    missing = "00000000-0000-0000-0000-000000000000"
    assert client.get(f"/v1/watches/{missing}").status_code == 404
    assert client.delete(f"/v1/watches/{missing}").status_code == 404
    assert client.post(f"/v1/watches/{missing}/check").status_code == 404


def test_reversed_and_oversized_windows_are_rejected():
    reversed_range = client.post(
        "/v1/watches",
        json=_watch(start_date="2026-09-20", end_date="2026-09-16"),
    )
    assert reversed_range.status_code == 400
    assert reversed_range.json()["error"]["code"] == "VALIDATION_ERROR"

    huge = client.post(
        "/v1/watches",
        json=_watch(start_date="2026-01-01", end_date="2027-01-01"),
    )
    assert huge.status_code == 400
    assert huge.json()["error"]["details"]["max_days"] == MAX_FLEXIBLE_DATE_SPAN_DAYS


def test_check_triggers_on_mock_inventory_unless_capped():
    created = client.post("/v1/watches", json=_watch()).json()
    ev = client.post(f"/v1/watches/{created['watch_id']}/check").json()
    assert ev["triggered"] is True
    assert ev["best_points"] is not None
    assert ev["hits"]
    assert all(h["synthetic"] for h in ev["hits"])

    refreshed = client.get(f"/v1/watches/{created['watch_id']}").json()
    assert refreshed["last_checked_at"] is not None
    assert refreshed["last_triggered_at"] is not None


def test_max_points_filters_hits():
    created = client.post("/v1/watches", json=_watch(max_points=1)).json()
    ev = client.post(f"/v1/watches/{created['watch_id']}/check").json()
    assert ev["triggered"] is False
    assert ev["hits"] == []
    assert ev["best_points"] is None
    assert "at or below 1 pts" in ev["reason"]

    refreshed = client.get(f"/v1/watches/{created['watch_id']}").json()
    assert refreshed["last_checked_at"] is not None
    assert refreshed["last_triggered_at"] is None


def test_real_data_only_ignores_mock_until_user_imports():
    created = client.post("/v1/watches", json=_watch(real_data_only=True)).json()
    empty = client.post(f"/v1/watches/{created['watch_id']}/check").json()
    assert empty["triggered"] is False
    assert "synthetic inventory excluded" in empty["reason"]

    client.post(
        "/v1/imports",
        json={
            "offers": [
                {
                    "origin": "JFK",
                    "destination": "LAX",
                    "departure_date": "2026-09-17",
                    "program": "alaska_mileage_plan",
                    "points": 12000,
                    "cabin": "economy",
                    "seats": 2,
                    "dep_local": "2026-09-17T08:00:00",
                }
            ]
        },
    )

    hit = client.post(f"/v1/watches/{created['watch_id']}/check").json()
    assert hit["triggered"] is True
    assert hit["best_points"] == 12000
    assert hit["hits"][0]["provider_id"] == "manual_import"
    assert hit["hits"][0]["synthetic"] is False
    assert hit["hits"][0]["departure_date"] == "2026-09-17"


def test_check_all_reports_triggered_count():
    client.post("/v1/watches", json=_watch(label="open"))
    client.post("/v1/watches", json=_watch(label="capped", max_points=1))

    body = client.post("/v1/watches/check").json()
    assert len(body["evaluations"]) == 2
    assert body["triggered_count"] == 1
    by_label = {e["label"]: e for e in body["evaluations"]}
    assert by_label["open"]["triggered"] is True
    assert by_label["capped"]["triggered"] is False
    assert any("does not poll" in n for n in body["notes"])
