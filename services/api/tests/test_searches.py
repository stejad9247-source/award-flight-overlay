"""Golden and endpoint tests for /v1/searches."""

from __future__ import annotations

import json
from pathlib import Path
from uuid import UUID

import pytest

from app.search_service import pointsme_probe


def _load(name: str, fixtures_dir: Path) -> dict:
    return json.loads((fixtures_dir / name).read_text(encoding="utf-8"))


@pytest.mark.parametrize(
    "fixture_name",
    [
        "one_way_nonstop.json",
        "one_way_one_stop.json",
        "round_trip.json",
        "business_cabin.json",
        "insufficient_seats.json",
        "no_results.json",
        "verification_cached.json",
        "verification_stale.json",
        "verification_confirmed_synthetic.json",
    ],
)
def test_golden_search_fixtures(client, fixtures_dir, fixture_name):
    data = _load(fixture_name, fixtures_dir)
    res = client.post("/v1/searches", json=data["request"])
    assert res.status_code == 200, res.text
    body = res.json()
    expect = data["expect"]
    assert body["status"] == expect["status"]
    assert UUID(body["search_id"])

    results = client.get(f"/v1/searches/{body['search_id']}/results")
    assert results.status_code == 200
    payload = results.json()
    assert payload["status"] == expect["status"]
    offers = payload["offers"]
    assert len(offers) >= expect.get("min_offers", 0 if expect["status"] == "NO_RESULTS" else 1)

    if offers:
        offer = offers[0]
        assert "provenance" in offer
        assert offer["provenance"]["provider_id"] == "mock"
        assert "observed_at" in offer
        assert "freshness_ttl_seconds" in offer
        assert "verification_status" in offer
        assert "confidence" in offer
        assert "match" in offer
        assert "explanation" in offer["match"]
        if "verification_status" in expect:
            assert offer["verification_status"] == expect["verification_status"]
        if "match_verdict" in expect:
            assert offer["match"]["verdict"] == expect["match_verdict"]
        if "cabin" in expect:
            assert offer["cabin"] == expect["cabin"]
        if "min_points" in expect:
            assert offer["points"] >= expect["min_points"]
        if "stops" in expect:
            assert len(offer["segments"]) == expect["stops"] + 1


@pytest.mark.parametrize(
    "fixture_name",
    ["invalid_airport.json", "invalid_round_trip.json"],
)
def test_invalid_requests(client, fixtures_dir, fixture_name):
    data = _load(fixture_name, fixtures_dir)
    res = client.post("/v1/searches", json=data["request"])
    assert res.status_code == data["expect"]["http_status"]
    err = res.json()["error"]
    assert err["code"] == data["expect"]["error_code"]
    assert "message" in err


def test_search_get_and_results_consistency(client):
    create = client.post(
        "/v1/searches",
        json={
            "origin": "JFK",
            "destination": "LAX",
            "departure_date": "2026-09-01",
            "trip_type": "one_way",
            "cabin": "economy",
            "passenger_count": 1,
            "min_award_seats": 1,
        },
    )
    assert create.status_code == 200
    search_id = create.json()["search_id"]

    meta = client.get(f"/v1/searches/{search_id}")
    assert meta.status_code == 200
    assert meta.json()["search_id"] == search_id
    assert meta.json()["status"] == "COMPLETED"

    results = client.get(f"/v1/searches/{search_id}/results")
    assert results.status_code == 200
    assert len(results.json()["offers"]) == meta.json()["result_count"]


def test_unknown_search_404(client):
    res = client.get("/v1/searches/00000000-0000-4000-8000-000000000000")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "SEARCH_NOT_FOUND"


def test_idempotency_key_returns_same_search(client):
    body = {
        "origin": "JFK",
        "destination": "LAX",
        "departure_date": "2026-09-01",
        "trip_type": "one_way",
        "cabin": "economy",
        "passenger_count": 1,
        "min_award_seats": 1,
    }
    a = client.post("/v1/searches", json=body, headers={"Idempotency-Key": "demo-key-1"})
    b = client.post("/v1/searches", json=body, headers={"Idempotency-Key": "demo-key-1"})
    assert a.status_code == 200 and b.status_code == 200
    assert a.json()["search_id"] == b.json()["search_id"]


def test_pointsme_not_invoked_on_search(client):
    probe = pointsme_probe()
    probe.invoked = False
    res = client.post(
        "/v1/searches",
        json={
            "origin": "JFK",
            "destination": "LAX",
            "departure_date": "2026-09-01",
            "trip_type": "one_way",
            "cabin": "economy",
            "passenger_count": 1,
            "min_award_seats": 1,
        },
    )
    assert res.status_code == 200
    assert probe.invoked is False


def test_deterministic_across_two_creates(client):
    body = {
        "origin": "JFK",
        "destination": "LAX",
        "departure_date": "2026-09-01",
        "trip_type": "one_way",
        "cabin": "economy",
        "passenger_count": 1,
        "min_award_seats": 1,
    }
    a = client.post("/v1/searches", json=body).json()
    b = client.post("/v1/searches", json=body).json()
    ra = client.get(f"/v1/searches/{a['search_id']}/results").json()["offers"][0]
    rb = client.get(f"/v1/searches/{b['search_id']}/results").json()["offers"][0]
    # offer content deterministic; search_id differs
    assert a["search_id"] != b["search_id"]
    for key in ("points", "taxes_fees", "verification_status", "program", "cabin"):
        assert ra[key] == rb[key]
