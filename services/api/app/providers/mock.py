"""Deterministic mock award provider for local development and tests."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from hashlib import sha1

from app.models import (
    AwardOffer,
    Cabin,
    DataProvenance,
    ProviderCapabilities,
    SearchRequest,
    Segment,
    VerificationStatus,
)


class MockAwardProvider:
    """Returns stable synthetic awards keyed by route + date + flight number."""

    PROVIDER_ID = "mock"
    DISPLAY_NAME = "Mock Award Provider"

    def __init__(self, *, observed_at: datetime | None = None) -> None:
        self._observed_at = observed_at or datetime(2026, 8, 1, 12, 0, tzinfo=UTC)

    @property
    def capabilities(self) -> ProviderCapabilities:
        return ProviderCapabilities(
            provider_id=self.PROVIDER_ID,
            display_name=self.DISPLAY_NAME,
            supported_search_fields=[
                "origin",
                "destination",
                "dep_date",
                "cabin",
                "flight_number",
                "segment_count",
            ],
            freshness_ttl_seconds=900,
            verification_quality="estimated",
            deep_link_support=True,
            rate_limit_per_minute=None,
            requires_user_consent=False,
            live_enabled=False,
        )

    def health(self) -> dict[str, str]:
        return {"status": "ok", "provider": self.PROVIDER_ID, "mode": "deterministic"}

    def search_awards(self, request: SearchRequest) -> list[AwardOffer]:
        itinerary = request.itinerary
        first = itinerary.segments[0]
        last = itinerary.segments[-1]
        route_key = f"{first.origin}-{last.destination}-{first.dep_local.date().isoformat()}"
        flight_key = first.flight_number or "NOFLIGHT"
        digest = sha1(f"{route_key}|{flight_key}|{itinerary.cabin.value}".encode()).hexdigest()

        # Deterministic points from digest (stable across runs).
        points = 20_000 + (int(digest[:6], 16) % 40_000)
        taxes = round(5.60 + (int(digest[6:8], 16) % 50), 2)
        seats = 1 + (int(digest[8:10], 16) % 4)

        offer_segments = [
            Segment(
                origin=seg.origin,
                destination=seg.destination,
                dep_local=seg.dep_local,
                arr_local=seg.arr_local,
                marketing_carrier=seg.marketing_carrier or "AA",
                operating_carrier=seg.operating_carrier or seg.marketing_carrier or "AA",
                flight_number=seg.flight_number or f"AA{(int(digest[10:12], 16) % 900) + 100}",
            )
            for seg in itinerary.segments
        ]

        return [
            AwardOffer(
                provider_id=self.PROVIDER_ID,
                provider_display_name=self.DISPLAY_NAME,
                program="American Airlines AAdvantage",
                points=points,
                taxes_fees=taxes,
                tax_currency="USD",
                cabin=itinerary.cabin if itinerary.cabin != Cabin.UNKNOWN else Cabin.ECONOMY,
                segments=offer_segments,
                seats=seats,
                booking_link=f"https://example.invalid/mock-award/{digest[:12]}",
                observed_at=self._observed_at,
                freshness_ttl_seconds=self.capabilities.freshness_ttl_seconds,
                verification_status=VerificationStatus.ESTIMATED,
                confidence=0.85,
                transfer_compatibility={
                    "from": "Amex Membership Rewards",
                    "ratio": "1:1",
                    "bonus_label": None,
                    "warning": "Transfers are generally irreversible; re-check availability first.",
                },
                source_metadata={
                    "route_key": route_key,
                    "digest": digest[:16],
                    "valid_until": (
                        self._observed_at
                        + timedelta(seconds=self.capabilities.freshness_ttl_seconds)
                    ).isoformat(),
                },
                provenance=DataProvenance(
                    provider_id=self.PROVIDER_ID,
                    observed_at=self._observed_at,
                    ingest_method="mock",
                    raw_ref=f"mock:{digest[:16]}",
                ),
            )
        ]
