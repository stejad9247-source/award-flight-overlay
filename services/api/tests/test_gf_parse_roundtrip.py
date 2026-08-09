"""Round-trip: fixture-extracted host itinerary → POST /v1/matches (P2-T3 spike)."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

from app.models import (
    AwardOffer,
    Cabin,
    DataProvenance,
    MatchVerdict,
    NormalizedItinerary,
    Segment,
    VerificationStatus,
)

# Host payload produced by extension parser against synthetic expanded fixture.
# PENDING-REAL-FIXTURES: replace when human GF HTML exists.
HOST_FROM_SYNTHETIC_PARSE = {
    "cabin": "economy",
    "stops": 0,
    "passenger_count": 1,
    "host_id": "gf-fixture-parse",
    "segments": [
        {
            "origin": "JFK",
            "destination": "LAX",
            "dep_local": "2026-09-01T14:00:00",
            "arr_local": "2026-09-01T17:10:00",
            "dep_utc": "2026-09-01T18:00:00Z",
            "arr_utc": "2026-09-02T00:10:00Z",
            "marketing_carrier": "DL",
            "operating_carrier": "DL",
            "flight_number": "DL123",
        }
    ],
}


def _mock_offer(**seg_overrides) -> dict:
    seg = {
        "origin": "JFK",
        "destination": "LAX",
        "dep_local": "2026-09-01T14:00:00",
        "arr_local": "2026-09-01T17:10:00",
        "dep_utc": "2026-09-01T18:00:00Z",
        "arr_utc": "2026-09-02T00:10:00Z",
        "marketing_carrier": "DL",
        "operating_carrier": "DL",
        "flight_number": "DL123",
    }
    seg.update(seg_overrides)
    offer = AwardOffer(
        offer_id="mock-roundtrip-1",
        provider_id="mock",
        provider_display_name="Mock Award Provider",
        program="aa_aadvantage",
        points=25000,
        taxes_fees=5.6,
        tax_currency="USD",
        cabin=Cabin.ECONOMY,
        segments=[Segment.model_validate(seg)],
        seats=2,
        observed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC),
        freshness_ttl_seconds=900,
        verification_status=VerificationStatus.ESTIMATED,
        confidence=0.8,
        provenance=DataProvenance(
            provider_id="mock",
            provider_display_name="Mock Award Provider",
            observed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC),
            ingest_method="mock",
        ),
        match={
            "verdict": MatchVerdict.POSSIBLE_MATCH,
            "confidence": 0.4,
            "explanation": "pre-match",
            "signals": [],
        },
    )
    return offer.model_dump(mode="json")


def test_roundtrip_matched_and_no_match(client):
    matched_offer = _mock_offer()
    no_match_offer = _mock_offer(
        destination="SFO",
        flight_number="DL999",
        dep_local="2026-09-01T09:00:00",
        dep_utc="2026-09-01T13:00:00Z",
    )
    no_match_offer["offer_id"] = "mock-roundtrip-2"

    res = client.post(
        "/v1/matches",
        json={
            "host_itinerary": HOST_FROM_SYNTHETIC_PARSE,
            "offers": [matched_offer, no_match_offer],
            "cabin_flexible": False,
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    by_id = {r["offer_id"]: r["match"] for r in body["results"]}
    assert by_id["mock-roundtrip-1"]["verdict"] == "MATCHED"
    assert "flight_number exact" in by_id["mock-roundtrip-1"]["explanation"]
    assert by_id["mock-roundtrip-2"]["verdict"] == "NO_MATCH"
    assert by_id["mock-roundtrip-2"]["signals"]


def test_host_payload_validates_as_normalized_itinerary():
    NormalizedItinerary.model_validate(HOST_FROM_SYNTHETIC_PARSE)


def test_pending_real_fixtures_flag():
    """Spike must not treat missing human GF HTML as production-ready."""
    root = Path(__file__).resolve().parents[3]
    gf = root / "apps" / "extension" / "tests" / "fixtures" / "google-flights"
    real_html = list(gf.glob("*.html"))
    assert real_html == [], (
        "Human fixtures appeared — update SPIKE_GOOGLE_FLIGHTS_PARSING.md "
        "and remove PENDING-REAL-FIXTURES conclusions"
    )
    marker = root / "docs" / "SPIKE_GOOGLE_FLIGHTS_PARSING.md"
    text = marker.read_text(encoding="utf-8")
    assert "PENDING-REAL-FIXTURES" in text
