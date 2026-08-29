"""
Manual import provider (Mode B) — user-supplied award availability.

This is the only path to real inventory in this repo: no zero-cost live award
feed exists (B-DATA-001, ADR-015/ADR-016). The user is responsible for the
legality of whatever they import; we only store and match it.
"""

from __future__ import annotations

from datetime import UTC, datetime, time, timedelta

from app.import_store import ImportStore, get_import_store
from app.models import (
    AwardOffer,
    Cabin,
    DataProvenance,
    ManualAwardImport,
    MatchResult,
    MatchVerdict,
    NormalizedSearchRequest,
    ProviderCapabilities,
    Segment,
    VerificationStatus,
)

# User-supplied rows go stale quickly; award seats move.
_DEFAULT_TTL_SECONDS = 86_400


class ManualImportProvider:
    PROVIDER_ID = "manual_import"
    DISPLAY_NAME = "Manual Import"

    def __init__(self, store: ImportStore | None = None) -> None:
        self.store = store or get_import_store()

    @property
    def capabilities(self) -> ProviderCapabilities:
        return ProviderCapabilities(
            provider_id=self.PROVIDER_ID,
            display_name=self.DISPLAY_NAME,
            supported_search_fields=["origin", "destination", "departure_date", "cabin", "program"],
            freshness_ttl_seconds=_DEFAULT_TTL_SECONDS,
            verification_quality="manual",
            deep_link_support=False,
            rate_limit_per_minute=None,
            requires_user_consent=False,
            live_enabled=False,
        )

    def health(self) -> dict[str, str]:
        return {
            "status": "ok",
            "provider": self.PROVIDER_ID,
            "mode": "user_import",
            "stored_offers": str(self.store.count()),
        }

    def search_awards(self, request: NormalizedSearchRequest) -> list[AwardOffer]:
        matches = [
            offer
            for offer in self.store.all_offers()
            if self._matches_request(offer, request)
        ]
        matches.sort(key=lambda o: o.points)
        return matches

    @staticmethod
    def _matches_request(offer: AwardOffer, request: NormalizedSearchRequest) -> bool:
        first, last = offer.segments[0], offer.segments[-1]
        if first.origin.upper() != request.origin.upper():
            return False
        if last.destination.upper() != request.destination.upper():
            return False
        if first.dep_local.date() != request.departure_date:
            return False
        if offer.cabin != request.cabin:
            return False
        if offer.seats < request.min_award_seats:
            return False
        if request.preferred_programs and offer.program not in request.preferred_programs:
            return False
        return True


def manual_import_to_offer(
    item: ManualAwardImport,
    *,
    index: int,
    observed_at: datetime | None = None,
) -> AwardOffer:
    """Widen a user row into a full AwardOffer. Raises ValueError on bad input."""
    observed = observed_at or datetime.now(UTC)

    dep_local = item.dep_local or datetime.combine(item.departure_date, time(0, 0))
    if dep_local.date() != item.departure_date:
        raise ValueError(
            f"dep_local date {dep_local.date().isoformat()} does not match "
            f"departure_date {item.departure_date.isoformat()}"
        )

    arr_local = item.arr_local or (dep_local + timedelta(hours=3))
    if arr_local < dep_local:
        raise ValueError("arr_local is before dep_local")

    origin = item.origin.upper()
    destination = item.destination.upper()
    if origin == destination:
        raise ValueError("origin and destination are the same airport")

    program = item.program.strip().lower().replace(" ", "_").replace("-", "_")
    if not program:
        raise ValueError("program is empty")

    return AwardOffer(
        offer_id=f"manual-{item.departure_date.isoformat()}-{origin}{destination}-{program}-{index}",
        provider_id=ManualImportProvider.PROVIDER_ID,
        provider_display_name=ManualImportProvider.DISPLAY_NAME,
        program=program,
        points=item.points,
        taxes_fees=item.taxes_fees,
        tax_currency=item.tax_currency.upper(),
        cabin=item.cabin or Cabin.ECONOMY,
        segments=[
            Segment(
                origin=origin,
                destination=destination,
                dep_local=dep_local,
                arr_local=arr_local,
                marketing_carrier=(item.marketing_carrier or "").upper() or None,
                operating_carrier=(item.operating_carrier or item.marketing_carrier or "").upper()
                or None,
                flight_number=(item.flight_number or "").upper().replace(" ", "") or None,
            )
        ],
        seats=item.seats,
        booking_link=item.booking_link,
        observed_at=observed,
        freshness_ttl_seconds=_DEFAULT_TTL_SECONDS,
        # User-reported availability is never treated as vendor-confirmed.
        verification_status=VerificationStatus.ESTIMATED,
        confidence=0.5,
        transfer_compatibility=None,
        source_metadata={
            "synthetic": False,
            "user_supplied": True,
            "source_note": item.source_note,
        },
        provenance=DataProvenance(
            provider_id=ManualImportProvider.PROVIDER_ID,
            provider_display_name=ManualImportProvider.DISPLAY_NAME,
            observed_at=observed,
            ingest_method="manual_import",
            raw_ref=item.source_note,
        ),
        match=MatchResult(
            verdict=MatchVerdict.POSSIBLE_MATCH,
            confidence=0.4,
            explanation=(
                "User-imported availability; run POST /v1/matches with a host itinerary to score it"
            ),
            signals=["manual import; not verified by this project"],
        ),
    )
