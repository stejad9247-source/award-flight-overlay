"""Flexible-date search — cheapest award points per day across a range."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.import_store import get_import_store
from app.main import app
from app.search_service import MAX_FLEXIBLE_DATE_SPAN_DAYS

client = TestClient(app)


@pytest.fixture(autouse=True)
def _clean_store():
    get_import_store().clear()
    yield
    get_import_store().clear()


def _search(**overrides) -> dict:
    body = {
        "origin": "JFK",
        "destination": "LAX",
        "start_date": "2026-09-16",
        "end_date": "2026-09-20",
        "cabin": "economy",
    }
    body.update(overrides)
    return client.post("/v1/searches/flexible-dates", json=body).json()


def test_returns_one_cell_per_day_with_a_best_date():
    body = _search()
    assert [d["departure_date"] for d in body["days"]] == [
        "2026-09-16",
        "2026-09-17",
        "2026-09-18",
        "2026-09-19",
        "2026-09-20",
    ]

    priced = [d for d in body["days"] if d["cheapest_points"] is not None]
    assert priced, "mock inventory should price every day"
    for cell in priced:
        assert cell["offer_count"] > 0
        assert cell["program"]
        assert cell["provider_id"]

    # best_date must actually be the minimum, not just the first priced day.
    cheapest = min(d["cheapest_points"] for d in priced)
    assert body["best_points"] == cheapest
    assert body["best_date"] == next(
        d["departure_date"] for d in priced if d["cheapest_points"] == cheapest
    )


def test_single_day_range_is_allowed():
    body = _search(start_date="2026-09-16", end_date="2026-09-16")
    assert len(body["days"]) == 1


def test_reversed_range_is_rejected():
    res = client.post(
        "/v1/searches/flexible-dates",
        json={
            "origin": "JFK",
            "destination": "LAX",
            "start_date": "2026-09-20",
            "end_date": "2026-09-16",
        },
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_oversized_range_is_rejected_rather_than_fanning_out():
    res = client.post(
        "/v1/searches/flexible-dates",
        json={
            "origin": "JFK",
            "destination": "LAX",
            "start_date": "2026-01-01",
            "end_date": "2027-01-01",
        },
    )
    assert res.status_code == 400
    details = res.json()["error"]["details"]
    assert details["max_days"] == MAX_FLEXIBLE_DATE_SPAN_DAYS
    assert details["requested_days"] > MAX_FLEXIBLE_DATE_SPAN_DAYS


def test_no_availability_days_report_null_rather_than_vanishing():
    body = _search(destination="ZZZ")
    assert len(body["days"]) == 5
    assert all(d["cheapest_points"] is None for d in body["days"])
    assert all(d["offer_count"] == 0 for d in body["days"])
    assert body["best_date"] is None
    assert any("No award availability" in n for n in body["notes"])


def test_user_import_wins_the_day_when_cheaper_than_mock():
    client.post(
        "/v1/imports",
        json={
            "offers": [
                {
                    "origin": "JFK",
                    "destination": "LAX",
                    "departure_date": "2026-09-18",
                    "program": "alaska_mileage_plan",
                    "points": 900,
                    "cabin": "economy",
                    "seats": 2,
                    "dep_local": "2026-09-18T08:00:00",
                }
            ]
        },
    )

    body = _search()
    by_date = {d["departure_date"]: d for d in body["days"]}
    cell = by_date["2026-09-18"]
    assert cell["cheapest_points"] == 900
    assert cell["provider_id"] == "manual_import"
    assert body["best_date"] == "2026-09-18"
