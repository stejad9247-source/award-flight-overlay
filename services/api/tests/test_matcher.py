"""Golden tests for explainable itinerary matcher."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

import pytest

from app.airports_tz import to_airport_local
from app.matcher import match_itineraries, match_offer
from app.models import (
    AwardOffer,
    Cabin,
    DataProvenance,
    MatchCompareRequest,
    MatchVerdict,
    NormalizedItinerary,
    VerificationStatus,
)

MATCH_FIXTURES = sorted((Path(__file__).parent / "fixtures" / "match").glob("*.json"))


@pytest.mark.parametrize("fixture_path", MATCH_FIXTURES, ids=lambda p: p.stem)
def test_golden_match_fixtures(fixture_path: Path):
    data = json.loads(fixture_path.read_text(encoding="utf-8"))
    host = NormalizedItinerary.model_validate(data["host"])
    candidate = NormalizedItinerary.model_validate(data["candidate"])
    result = match_itineraries(host, candidate, cabin_flexible=data.get("cabin_flexible", False))
    expect = data["expect"]
    assert result.verdict.value == expect["verdict"], result.explanation
    if "verdict_not" in expect:
        assert result.verdict.value != expect["verdict_not"]
    for needle in expect.get("signals_contain", []):
        assert any(needle in s for s in result.signals), (
            f"missing signal containing {needle!r} in {result.signals}"
        )
        assert needle in result.explanation
    # Determinism
    again = match_itineraries(host, candidate, cabin_flexible=data.get("cabin_flexible", False))
    assert again.model_dump() == result.model_dump()

    if "assert_local_from_utc" in expect:
        meta = expect["assert_local_from_utc"]
        utc = datetime.fromisoformat(meta["utc"].replace("Z", "+00:00"))
        assert to_airport_local(utc, "JFK") == datetime.fromisoformat(meta["jfk_local"])
        assert to_airport_local(utc, "LAX") == datetime.fromisoformat(meta["lax_local"])


def test_match_endpoint_updates_offer_comparison(client):
    host = {
        "cabin": "economy",
        "stops": 0,
        "passenger_count": 1,
        "host_id": "api-host",
        "segments": [
            {
                "origin": "JFK",
                "destination": "LAX",
                "dep_local": "2026-09-01T14:00:00",
                "arr_local": "2026-09-01T17:00:00",
                "dep_utc": "2026-09-01T18:00:00Z",
                "arr_utc": "2026-09-02T00:00:00Z",
                "marketing_carrier": "DL",
                "operating_carrier": "DL",
                "flight_number": "DL123",
            }
        ],
    }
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
    offers = client.get(f"/v1/searches/{create.json()['search_id']}/results").json()["offers"]
    # Replace offer segments with host-aligned synthetic segments for MATCHED path.
    offer = offers[0]
    offer["segments"] = host["segments"]
    offer["cabin"] = "economy"
    res = client.post(
        "/v1/matches",
        json={"host_itinerary": host, "offers": [offer], "cabin_flexible": False},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["results"][0]["match"]["verdict"] == "MATCHED"
    assert body["results"][0]["match"]["signals"]
    MatchCompareRequest.model_validate(
        {"host_itinerary": host, "offers": [offer], "cabin_flexible": False}
    )


def test_match_offer_helper_uses_offer_cabin_and_segments():
    host = NormalizedItinerary.model_validate(
        {
            "cabin": "economy",
            "stops": 0,
            "passenger_count": 1,
            "host_id": "h",
            "segments": [
                {
                    "origin": "JFK",
                    "destination": "LAX",
                    "dep_local": "2026-09-01T14:00:00",
                    "arr_local": "2026-09-01T17:00:00",
                    "dep_utc": "2026-09-01T18:00:00Z",
                    "arr_utc": "2026-09-02T00:00:00Z",
                    "marketing_carrier": "DL",
                    "operating_carrier": "DL",
                    "flight_number": "DL123",
                }
            ],
        }
    )
    offer = AwardOffer(
        offer_id="o1",
        provider_id="mock",
        provider_display_name="Mock",
        program="aa_aadvantage",
        points=25000,
        taxes_fees=5.6,
        tax_currency="USD",
        cabin=Cabin.ECONOMY,
        segments=host.segments,
        observed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC),
        freshness_ttl_seconds=900,
        verification_status=VerificationStatus.ESTIMATED,
        confidence=0.5,
        provenance=DataProvenance(
            provider_id="mock",
            provider_display_name="Mock",
            observed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC),
            ingest_method="mock",
        ),
        match={"verdict": MatchVerdict.POSSIBLE_MATCH, "confidence": 0.4, "explanation": "x"},
    )
    result = match_offer(host, offer)
    assert result.verdict == MatchVerdict.MATCHED
