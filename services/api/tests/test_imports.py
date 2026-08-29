"""Manual import (Mode B) — the only real-data path in this repo."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.import_store import get_import_store
from app.main import app


@pytest.fixture(autouse=True)
def _clean_store():
    get_import_store().clear()
    yield
    get_import_store().clear()


client = TestClient(app)


def _row(**overrides) -> dict:
    base = {
        "origin": "JFK",
        "destination": "LAX",
        "departure_date": "2026-09-16",
        "program": "aa_aadvantage",
        "points": 30000,
        "taxes_fees": 5.6,
        "cabin": "economy",
        "seats": 2,
        "dep_local": "2026-09-16T08:00:00",
        "marketing_carrier": "AA",
    }
    base.update(overrides)
    return base


def test_import_accepts_rows_and_reports_totals():
    res = client.post("/v1/imports", json={"offers": [_row(), _row(program="united_mileageplus")]})
    assert res.status_code == 200
    body = res.json()
    assert body["accepted"] == 2
    assert body["rejected"] == []
    assert body["total_stored"] == 2

    summary = client.get("/v1/imports").json()
    assert summary["total_stored"] == 2
    assert summary["programs"] == ["aa_aadvantage", "united_mileageplus"]
    assert summary["routes"] == ["JFK-LAX"]


def test_bad_row_is_rejected_without_discarding_the_good_ones():
    res = client.post(
        "/v1/imports",
        json={
            "offers": [
                _row(),
                _row(origin="LAX", destination="LAX"),
                _row(dep_local="2026-09-17T08:00:00"),
            ]
        },
    )
    body = res.json()
    assert body["accepted"] == 1
    assert [r["index"] for r in body["rejected"]] == [1, 2]
    assert "same airport" in body["rejected"][0]["reason"]
    assert "does not match" in body["rejected"][1]["reason"]
    assert body["total_stored"] == 1


def test_imported_offers_reach_search_results_alongside_mock():
    client.post("/v1/imports", json={"offers": [_row(points=1234, program="my_program")]})

    search = client.post(
        "/v1/searches",
        json={
            "origin": "JFK",
            "destination": "LAX",
            "departure_date": "2026-09-16",
            "trip_type": "one_way",
            "passenger_count": 1,
            "cabin": "economy",
        },
    ).json()
    results = client.get(f"/v1/searches/{search['search_id']}/results").json()

    by_program = {o["program"]: o for o in results["offers"]}
    assert "my_program" in by_program, "user import must appear in search results"

    mine = by_program["my_program"]
    assert mine["provider_id"] == "manual_import"
    assert mine["provenance"]["ingest_method"] == "manual_import"
    assert mine["source_metadata"]["user_supplied"] is True
    # Never claim we verified a user-supplied row.
    assert mine["verification_status"] == "ESTIMATED"

    # Cheapest first across providers, so the badge picks the true best.
    points = [o["points"] for o in results["offers"]]
    assert points == sorted(points)
    assert results["offers"][0]["program"] == "my_program"
    assert any("user-imported" in n for n in results["notes"])


def test_imports_are_filtered_by_route_date_and_cabin():
    client.post(
        "/v1/imports",
        json={
            "offers": [
                _row(),
                _row(destination="SFO"),
                _row(departure_date="2026-10-01", dep_local="2026-10-01T08:00:00"),
                _row(cabin="business"),
                _row(seats=0),
            ]
        },
    )

    search = client.post(
        "/v1/searches",
        json={
            "origin": "JFK",
            "destination": "LAX",
            "departure_date": "2026-09-16",
            "trip_type": "one_way",
            "passenger_count": 1,
            "cabin": "economy",
            "min_award_seats": 1,
        },
    ).json()
    results = client.get(f"/v1/searches/{search['search_id']}/results").json()

    manual = [o for o in results["offers"] if o["provider_id"] == "manual_import"]
    assert len(manual) == 1, "only the matching route/date/cabin/seats row should return"


def test_replace_and_delete_clear_user_data():
    client.post("/v1/imports", json={"offers": [_row(), _row(program="b")]})
    replaced = client.post(
        "/v1/imports", json={"offers": [_row(program="c")], "replace_existing": True}
    ).json()
    assert replaced["total_stored"] == 1

    exported = client.get("/v1/imports/export").json()
    assert len(exported) == 1
    assert exported[0]["program"] == "c"

    assert client.delete("/v1/imports").json()["total_stored"] == 0
    assert client.get("/v1/imports").json()["total_stored"] == 0
