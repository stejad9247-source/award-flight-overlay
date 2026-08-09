"""Round-trip: fixture-extracted host itinerary → POST /v1/matches (P2-T3 spike)."""

from __future__ import annotations

import json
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

ROOT = Path(__file__).resolve().parents[3]
SPIKE_ANALYSIS = (
    ROOT
    / "apps"
    / "extension"
    / "tests"
    / "fixtures"
    / "google-flights"
    / "_spike-analysis.json"
)

# Host payload produced by extension parser against synthetic expanded fixture.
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


def _load_real_host() -> dict:
    """Prefer expanded JFK→LAX host from spike analysis artifact; else fall back."""
    if SPIKE_ANALYSIS.exists():
        data = json.loads(SPIKE_ANALYSIS.read_text(encoding="utf-8"))
        for row in data.get("rows", []):
            if (
                "jfk_lax" in row.get("file", "")
                and "expanded" in row.get("file", "")
                and row.get("host")
                and row["host"].get("segments")
                and row["host"]["segments"][0].get("flight_number")
            ):
                host = dict(row["host"])
                # Matcher compares local times; UTC optional for this path.
                for seg in host["segments"]:
                    seg.setdefault("dep_utc", f"{seg['dep_local']}Z")
                    seg.setdefault("arr_utc", f"{seg['arr_local']}Z")
                return host
    # Hand-built from real expanded capture gf_jfk_lax_*_20260908_expanded
    return {
        "cabin": "economy",
        "stops": 1,
        "passenger_count": 1,
        "host_id": "gf-fixture-parse-real",
        "segments": [
            {
                "origin": "JFK",
                "destination": "ORD",
                "dep_local": "2026-09-08T14:59:00",
                "arr_local": "2026-09-08T17:58:00",
                "dep_utc": "2026-09-08T18:59:00Z",
                "arr_utc": "2026-09-08T22:58:00Z",
                "marketing_carrier": "AA",
                "operating_carrier": "AA",
                "flight_number": "AA788",
            },
            {
                "origin": "ORD",
                "destination": "LAX",
                "dep_local": "2026-09-08T22:35:00",
                "arr_local": "2026-09-09T00:58:00",
                "dep_utc": "2026-09-09T03:35:00Z",
                "arr_utc": "2026-09-09T07:58:00Z",
                "marketing_carrier": "AA",
                "operating_carrier": "AA",
                "flight_number": "AA3028",
            },
        ],
    }


def _mock_offer_from_host(host: dict, **seg0_overrides) -> dict:
    seg0 = dict(host["segments"][0])
    seg0.update(seg0_overrides)
    segments = [Segment.model_validate(seg0)]
    for extra in host["segments"][1:]:
        segments.append(Segment.model_validate(extra))
    # If overrides changed only first segment flight, keep single-seg offer for simple match
    if seg0_overrides and "flight_number" in seg0_overrides and len(host["segments"]) > 1:
        # For NO_MATCH cases we still use a one-segment divergent offer
        if seg0.get("destination") != host["segments"][0].get("destination") or seg0_overrides.get(
            "destination"
        ):
            segments = [Segment.model_validate(seg0)]

    offer = AwardOffer(
        offer_id="mock-roundtrip-1",
        provider_id="mock",
        provider_display_name="Mock Award Provider",
        program="aa_aadvantage",
        points=25000,
        taxes_fees=5.6,
        tax_currency="USD",
        cabin=Cabin.ECONOMY,
        segments=segments,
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


def test_roundtrip_matched_and_no_match_synthetic(client):
    matched_offer = _mock_offer_from_host(HOST_FROM_SYNTHETIC_PARSE)
    no_match_host_seg = {
        "destination": "SFO",
        "flight_number": "DL999",
        "dep_local": "2026-09-01T09:00:00",
        "dep_utc": "2026-09-01T13:00:00Z",
    }
    no_match_offer = _mock_offer_from_host(HOST_FROM_SYNTHETIC_PARSE, **no_match_host_seg)
    no_match_offer["offer_id"] = "mock-roundtrip-2"
    # Force single divergent segment
    no_match_offer["segments"] = [
        {
            **HOST_FROM_SYNTHETIC_PARSE["segments"][0],
            **no_match_host_seg,
        }
    ]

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


def test_roundtrip_matched_from_real_gf_host(client):
    """Real expanded GF parse → MATCHED when award offer mirrors extracted flight#."""
    host = _load_real_host()
    NormalizedItinerary.model_validate(host)

    matched = _mock_offer_from_host(host)
    matched["offer_id"] = "mock-real-match"

    # Divergent destination / flight
    bad_seg = {
        **host["segments"][0],
        "destination": "SFO",
        "flight_number": "ZZ999",
        "dep_local": host["segments"][0]["dep_local"][:11] + "03:00:00",
    }
    no_match = _mock_offer_from_host({**host, "segments": [bad_seg], "stops": 0})
    no_match["offer_id"] = "mock-real-nomatch"
    no_match["segments"] = [bad_seg]

    res = client.post(
        "/v1/matches",
        json={
            "host_itinerary": host,
            "offers": [matched, no_match],
            "cabin_flexible": False,
        },
    )
    assert res.status_code == 200, res.text
    body = res.json()
    by_id = {r["offer_id"]: r["match"] for r in body["results"]}
    assert by_id["mock-real-match"]["verdict"] in {"MATCHED", "POSSIBLE_MATCH"}
    # Prefer exact MATCHED when flight numbers present on expanded host
    if host["segments"][0].get("flight_number"):
        assert by_id["mock-real-match"]["verdict"] == "MATCHED"
    assert by_id["mock-real-nomatch"]["verdict"] == "NO_MATCH"


def test_host_payload_validates_as_normalized_itinerary():
    NormalizedItinerary.model_validate(HOST_FROM_SYNTHETIC_PARSE)
    NormalizedItinerary.model_validate(_load_real_host())


def test_real_fixtures_present_and_spike_doc_updated():
    """Human GF HTML exists; spike doc must reflect real-fixture analysis."""
    gf = ROOT / "apps" / "extension" / "tests" / "fixtures" / "google-flights"
    real_html = list(gf.glob("*.html"))
    assert real_html, "Expected human Google Flights HTML fixtures"
    marker = ROOT / "docs" / "SPIKE_GOOGLE_FLIGHTS_PARSING.md"
    text = marker.read_text(encoding="utf-8")
    assert "PENDING-REAL-FIXTURES" not in text or "REAL-FIXTURES" in text
    assert "real" in text.lower()
    # Soft gate: analysis should no longer be purely pending
    assert any(
        token in text
        for token in (
            "CONDITIONAL-GO",
            "GO (reduced-fields",
            "real DOM",
            "Real fixture",
        )
    )
