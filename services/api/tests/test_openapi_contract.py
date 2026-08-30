"""OpenAPI contract tests and drift detection against packages/contracts."""

from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.models import ErrorResponse, SearchResponse, SearchResultsResponse

ROOT = Path(__file__).resolve().parents[3]
CONTRACT_OPENAPI = ROOT / "packages" / "contracts" / "openapi.json"


def test_openapi_contains_search_paths_and_schemas():
    schema = app.openapi()
    paths = schema["paths"]
    assert "/v1/searches" in paths
    assert "/v1/searches/{search_id}" in paths
    assert "/v1/searches/{search_id}/results" in paths
    assert "/v1/matches" in paths
    assert "/v1/watches" in paths
    assert "/v1/watches/{watch_id}" in paths
    assert "/v1/watches/check" in paths
    assert "/v1/watches/{watch_id}/check" in paths
    assert "/v1/watches/export" in paths
    assert "/v1/account/export" in paths
    assert "/v1/account" in paths
    post = paths["/v1/searches"]["post"]
    params = post.get("parameters") or []
    names = {p.get("name") for p in params}
    assert "Idempotency-Key" in names
    components = schema.get("components", {}).get("schemas", {})
    for name in (
        "CreateSearchRequest",
        "NormalizedSearchRequest",
        "SearchResponse",
        "SearchResultsResponse",
        "AwardOffer",
        "MatchResult",
        "MatchCompareRequest",
        "MatchCompareResponse",
        "NormalizedItinerary",
        "DataProvenance",
        "ProviderCapabilities",
        "ErrorResponse",
        "CashOffer",
        "Watch",
        "WatchCreateRequest",
        "WatchEvaluation",
        "WatchListResponse",
    ):
        assert name in components, f"missing schema {name}"


def test_success_and_error_payloads_match_models(client: TestClient):
    ok = client.post(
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
    assert ok.status_code == 200
    SearchResponse.model_validate(ok.json())

    results = client.get(f"/v1/searches/{ok.json()['search_id']}/results")
    assert results.status_code == 200
    SearchResultsResponse.model_validate(results.json())

    bad = client.post(
        "/v1/searches",
        json={
            "origin": "JF",
            "destination": "LAX",
            "departure_date": "2026-09-01",
            "trip_type": "one_way",
            "cabin": "economy",
            "passenger_count": 1,
            "min_award_seats": 1,
        },
    )
    assert bad.status_code == 400
    ErrorResponse.model_validate(bad.json())


def test_checked_in_openapi_matches_app():
    """Fail CI if packages/contracts/openapi.json drifts from FastAPI schema."""
    live = app.openapi()
    assert CONTRACT_OPENAPI.exists(), "Run: uv run python scripts/export_openapi.py"
    checked = json.loads(CONTRACT_OPENAPI.read_text(encoding="utf-8"))
    assert set(checked["paths"]) == set(live["paths"])
    required = {
        "CreateSearchRequest",
        "SearchResponse",
        "SearchResultsResponse",
        "AwardOffer",
        "MatchResult",
        "MatchCompareRequest",
        "MatchCompareResponse",
        "ErrorResponse",
    }
    assert required <= set(live["components"]["schemas"])
    assert required <= set(checked["components"]["schemas"])
    assert checked["info"]["version"] == live["info"]["version"]
