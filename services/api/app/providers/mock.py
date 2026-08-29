"""Deterministic mock award provider for local development and tests."""

from __future__ import annotations

from datetime import UTC, datetime, time, timedelta
from hashlib import sha1
from zoneinfo import ZoneInfo

from app.airports_tz import zoneinfo_for
from app.models import (
    AwardOffer,
    Cabin,
    DataProvenance,
    MatchResult,
    MatchVerdict,
    NormalizedSearchRequest,
    ProviderCapabilities,
    Segment,
    VerificationStatus,
)

# Synthetic award programs. Real multi-program coverage needs a licensed feed or
# user import; these exist so comparison/ranking features are exercisable offline.
# (program_id, carrier, points_offset, taxes_offset, dep_hour_shift)
_PROGRAMS: tuple[tuple[str, str, int, float, int], ...] = (
    ("aa_aadvantage", "AA", 0, 0.0, 0),
    ("united_mileageplus", "UA", 7_500, 6.4, 0),
    ("air_canada_aeroplan", "AC", -3_000, 18.9, 0),
    ("flying_blue", "AF", 4_250, 31.5, 0),
    ("delta_skymiles", "DL", 12_000, 2.0, 3),
)

# Synthetic routes that force special fixture behaviors (not real inventory).
_NO_RESULTS_DEST = {"ZZZ", "XXX"}
_INSUFFICIENT_SEATS_DEST = {"SEA"}  # when min_award_seats >= 5
_STATUS_BY_DEST = {
    "BOS": VerificationStatus.CACHED,
    "MIA": VerificationStatus.STALE,
    "DFW": VerificationStatus.CONFIRMED,  # synthetic schema example only
}


class MockAwardProvider:
    """Returns stable synthetic awards keyed by normalized search fields."""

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
                "departure_date",
                "return_date",
                "cabin",
                "passenger_count",
                "min_award_seats",
                "trip_type",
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

    def search_awards(self, request: NormalizedSearchRequest) -> list[AwardOffer]:
        if request.destination in _NO_RESULTS_DEST:
            return []
        if request.destination in _INSUFFICIENT_SEATS_DEST and request.min_award_seats >= 5:
            return []

        digest = sha1(
            "|".join(
                [
                    request.origin,
                    request.destination,
                    request.departure_date.isoformat(),
                    request.trip_type.value,
                    request.cabin.value,
                    str(request.passenger_count),
                    str(request.min_award_seats),
                    str(request.return_date or ""),
                ]
            ).encode()
        ).hexdigest()

        stops = 1 if request.destination == "ORD" else 0
        verification = _STATUS_BY_DEST.get(request.destination, VerificationStatus.ESTIMATED)
        # Mock inventory is never truly live-confirmed; CONFIRMED is a synthetic fixture label.
        seats = max(request.min_award_seats, 1 + (int(digest[8:10], 16) % 4))
        if request.destination == "ORD":
            seats = max(seats, request.min_award_seats)

        points = 20_000 + (int(digest[:6], 16) % 40_000)
        if request.cabin == Cabin.BUSINESS:
            points = 50_000 + (int(digest[:6], 16) % 30_000)
        elif request.cabin == Cabin.FIRST:
            points = 80_000 + (int(digest[:6], 16) % 40_000)

        taxes = round(5.60 + (int(digest[6:8], 16) % 50), 2)
        dep_hour = 8
        if request.departure_time_window and request.departure_time_window.earliest_local:
            dep_hour = request.departure_time_window.earliest_local.hour

        match_signals = [
            "No host itinerary provided at search time",
            "Run POST /v1/matches with a host NormalizedItinerary to score offers",
            "Mock inventory alone never yields MATCHED",
        ]
        match = MatchResult(
            verdict=MatchVerdict.POSSIBLE_MATCH,
            confidence=0.4,
            explanation="; ".join(match_signals),
            signals=match_signals,
        )

        ttl = self.capabilities.freshness_ttl_seconds
        if verification == VerificationStatus.STALE:
            ttl = 0

        offers: list[AwardOffer] = []
        for idx, (program, carrier, pts_offset, tax_offset, hour_shift) in enumerate(_PROGRAMS):
            if request.preferred_programs and program not in request.preferred_programs:
                continue

            # Spread deterministically per program so ranking has something to rank.
            spread = int(digest[10 + idx : 12 + idx] or "0", 16) % 9_000
            program_points = max(points + pts_offset + spread - 4_500, 1_000)
            program_taxes = round(taxes + tax_offset, 2)
            program_seats = max(1, seats - (idx % 2))
            program_hour = (dep_hour + hour_shift) % 24

            offers.append(
                AwardOffer(
                    offer_id=f"mock-{digest[:12]}-{program}",
                    provider_id=self.PROVIDER_ID,
                    provider_display_name=self.DISPLAY_NAME,
                    program=program,
                    points=program_points,
                    taxes_fees=program_taxes,
                    tax_currency="USD",
                    cabin=request.cabin,
                    segments=self._build_segments(
                        request,
                        stops=stops,
                        dep_hour=program_hour,
                        digest=digest,
                        carrier=carrier,
                    ),
                    seats=program_seats,
                    booking_link=f"https://example.invalid/mock-award/{digest[:12]}/{program}",
                    observed_at=self._observed_at,
                    freshness_ttl_seconds=ttl,
                    verification_status=verification,
                    confidence=0.85 if verification != VerificationStatus.STALE else 0.4,
                    transfer_compatibility={
                        "from": "amex_mr",
                        "to_program": program,
                        "ratio": "1:1",
                        "bonus_label": None,
                        "warning": (
                            "Transfers are generally irreversible; re-check availability "
                            "immediately before transferring points."
                        ),
                    },
                    source_metadata={
                        "digest": digest[:16],
                        "trip_type": request.trip_type.value,
                        "synthetic": True,
                        "valid_until": (
                            self._observed_at + timedelta(seconds=max(ttl, 0))
                        ).isoformat(),
                        "verification_note": (
                            "Mock statuses are synthetic fixtures; ESTIMATED is the default. "
                            "CONFIRMED from mock does not imply real inventory confirmation."
                        ),
                    },
                    provenance=DataProvenance(
                        provider_id=self.PROVIDER_ID,
                        provider_display_name=self.DISPLAY_NAME,
                        observed_at=self._observed_at,
                        ingest_method="mock",
                        raw_ref=f"mock:{digest[:16]}:{program}",
                    ),
                    match=match,
                )
            )

        offers.sort(key=lambda o: o.points)
        return offers

    def _build_segments(
        self,
        request: NormalizedSearchRequest,
        *,
        stops: int,
        dep_hour: int,
        digest: str,
        carrier: str = "AA",
    ) -> list[Segment]:
        day = request.departure_date
        flight_num = f"{carrier}{(int(digest[10:12], 16) % 900) + 100}"

        if stops == 0:
            dep_local = datetime.combine(day, time(dep_hour, 0))
            arr_local = datetime.combine(day, time(min(dep_hour + 6, 23), 15))
            return [
                Segment(
                    origin=request.origin,
                    destination=request.destination,
                    dep_local=dep_local,
                    arr_local=arr_local,
                    dep_utc=self._local_to_utc(dep_local, request.origin),
                    arr_utc=self._local_to_utc(arr_local, request.destination),
                    marketing_carrier=carrier,
                    operating_carrier=carrier,
                    flight_number=flight_num,
                )
            ]

        # One-stop via CLT (synthetic)
        dep1 = datetime.combine(day, time(dep_hour, 0))
        arr1 = datetime.combine(day, time(dep_hour + 2, 30))
        dep2 = datetime.combine(day, time(dep_hour + 4, 0))
        arr2 = datetime.combine(day, time(min(dep_hour + 7, 23), 45))
        return [
            Segment(
                origin=request.origin,
                destination="CLT",
                dep_local=dep1,
                arr_local=arr1,
                dep_utc=self._local_to_utc(dep1, request.origin),
                arr_utc=self._local_to_utc(arr1, "CLT"),
                marketing_carrier=carrier,
                operating_carrier=carrier,
                flight_number=flight_num,
            ),
            Segment(
                origin="CLT",
                destination=request.destination,
                dep_local=dep2,
                arr_local=arr2,
                dep_utc=self._local_to_utc(dep2, "CLT"),
                arr_utc=self._local_to_utc(arr2, request.destination),
                marketing_carrier=carrier,
                operating_carrier=carrier,
                flight_number=f"{carrier}{(int(digest[12:14], 16) % 900) + 100}",
            ),
        ]

    @staticmethod
    def _local_to_utc(local_naive: datetime, iata: str) -> datetime:
        zi = zoneinfo_for(iata) or ZoneInfo("UTC")
        return local_naive.replace(tzinfo=zi).astimezone(UTC)
