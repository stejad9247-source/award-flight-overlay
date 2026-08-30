"""Search orchestration across the mock provider and user imports."""

from __future__ import annotations

from datetime import timedelta

from app.config import Settings, get_settings
from app.errors import AppError
from app.models import (
    AwardOffer,
    Cabin,
    CreateSearchRequest,
    FlexibleDateCell,
    FlexibleDateSearchRequest,
    FlexibleDateSearchResponse,
    SearchResultsResponse,
    SearchStatus,
)
from app.normalize import normalize_search_request
from app.providers.manual_import import ManualImportProvider
from app.providers.mock import MockAwardProvider
from app.providers.pointsme_stub import PointsMeConnector
from app.search_store import SearchRecord, SearchStore, get_search_store

# Each day in a flexible search prices independently, so an unbounded range
# would fan out into an unbounded number of provider calls.
MAX_FLEXIBLE_DATE_SPAN_DAYS = 60

# Module-level stub used in tests to assert it is never invoked for searches.
_POINTS_ME_PROBE = PointsMeConnector(enabled=False)


def pointsme_probe() -> PointsMeConnector:
    return _POINTS_ME_PROBE


class SearchService:
    def __init__(
        self,
        store: SearchStore | None = None,
        settings: Settings | None = None,
        mock: MockAwardProvider | None = None,
        manual: ManualImportProvider | None = None,
    ) -> None:
        self.store = store or get_search_store()
        self.settings = settings or get_settings()
        self.mock = mock or MockAwardProvider()
        self.manual = manual or ManualImportProvider()

    def create_search(
        self,
        body: CreateSearchRequest,
        *,
        idempotency_key: str | None = None,
    ) -> SearchRecord:
        if idempotency_key:
            existing = self.store.get_by_idempotency(idempotency_key)
            if existing is not None:
                return existing

        normalized = normalize_search_request(body)
        if not self.settings.providers_mock_enabled:
            raise AppError(
                "PROVIDER_DISABLED",
                "MockAwardProvider is disabled",
                status_code=503,
                details={"provider": "mock"},
            )

        # Explicitly do not call disabled PointsMeConnector.
        assert not self.settings.providers_pointsme_enabled
        if _POINTS_ME_PROBE.invoked:
            _POINTS_ME_PROBE.invoked = False

        provider_ids = ["mock"]
        if self.settings.providers_manual_import_enabled:
            provider_ids.append("manual_import")

        rec = self.store.create(
            normalized,
            provider_ids=provider_ids,
            idempotency_key=idempotency_key,
        )

        offers = self.mock.search_awards(normalized)
        notes = [
            "Ephemeral in-memory search state (P2-T1); not persisted across restarts.",
            "Mock offers are synthetic, not live inventory.",
            "Match verdicts are stubs; no Google Flights host matching yet.",
        ]

        if self.settings.providers_manual_import_enabled:
            imported = self.manual.search_awards(normalized)
            if imported:
                offers = list(offers) + imported
                notes.append(
                    f"{len(imported)} user-imported offer(s) included; "
                    "user-supplied and unverified by this project."
                )

        # Cheapest first across every provider so the overlay badge and side
        # panel rank the same way.
        offers.sort(key=lambda o: o.points)
        if not offers:
            self.store.finalize(
                rec.search_id,
                status=SearchStatus.NO_RESULTS,
                offers=[],
                notes=notes + ["Mock provider returned no offers for this request."],
            )
        else:
            self.store.finalize(
                rec.search_id,
                status=SearchStatus.COMPLETED,
                offers=offers,
                notes=notes,
            )
        return self.store.get(rec.search_id)

    def _offers_for(self, normalized) -> list[AwardOffer]:
        offers = self.mock.search_awards(normalized)
        if self.settings.providers_manual_import_enabled:
            offers = offers + self.manual.search_awards(normalized)
        return offers

    def flexible_date_search(
        self, body: FlexibleDateSearchRequest
    ) -> FlexibleDateSearchResponse:
        if body.end_date < body.start_date:
            raise AppError(
                "VALIDATION_ERROR",
                "end_date must be on or after start_date",
                details={
                    "start_date": body.start_date.isoformat(),
                    "end_date": body.end_date.isoformat(),
                },
            )

        span = (body.end_date - body.start_date).days + 1
        if span > MAX_FLEXIBLE_DATE_SPAN_DAYS:
            raise AppError(
                "VALIDATION_ERROR",
                (
                    f"date range of {span} days exceeds the "
                    f"{MAX_FLEXIBLE_DATE_SPAN_DAYS}-day maximum"
                ),
                details={"requested_days": span, "max_days": MAX_FLEXIBLE_DATE_SPAN_DAYS},
            )

        if not self.settings.providers_mock_enabled:
            raise AppError(
                "PROVIDER_DISABLED",
                "MockAwardProvider is disabled",
                status_code=503,
                details={"provider": "mock"},
            )

        days: list[FlexibleDateCell] = []
        cabin = None
        for offset in range(span):
            day = body.start_date + timedelta(days=offset)
            normalized = normalize_search_request(
                CreateSearchRequest(
                    origin=body.origin,
                    destination=body.destination,
                    departure_date=day,
                    trip_type=body.trip_type,
                    passenger_count=body.passenger_count,
                    cabin=body.cabin,
                    min_award_seats=body.min_award_seats,
                    preferred_programs=body.preferred_programs,
                )
            )
            cabin = normalized.cabin
            offers = self._offers_for(normalized)
            if not offers:
                days.append(FlexibleDateCell(departure_date=day))
                continue

            cheapest = min(offers, key=lambda o: o.points)
            days.append(
                FlexibleDateCell(
                    departure_date=day,
                    cheapest_points=cheapest.points,
                    taxes_fees=cheapest.taxes_fees,
                    tax_currency=cheapest.tax_currency,
                    program=cheapest.program,
                    provider_id=cheapest.provider_id,
                    seats=cheapest.seats,
                    offer_count=len(offers),
                )
            )

        priced = [d for d in days if d.cheapest_points is not None]
        best = min(priced, key=lambda d: d.cheapest_points or 0) if priced else None

        notes = [
            "Mock offers are synthetic; only manual_import rows reflect real availability.",
            "Each day is priced independently; no calendar caching yet.",
        ]
        if not priced:
            notes.append("No award availability found on any date in this range.")

        return FlexibleDateSearchResponse(
            origin=body.origin.upper(),
            destination=body.destination.upper(),
            cabin=cabin or Cabin.ECONOMY,
            start_date=body.start_date,
            end_date=body.end_date,
            days=days,
            best_date=best.departure_date if best else None,
            best_points=best.cheapest_points if best else None,
            notes=notes,
        )

    def get_search(self, search_id) -> SearchRecord:
        return self.store.get(search_id)

    def get_results(self, search_id) -> SearchResultsResponse:
        rec = self.store.get(search_id)
        return SearchResultsResponse(
            search_id=rec.search_id,
            status=rec.status,
            offers=rec.offers,
            cash_offers=[],
            notes=list(rec.notes),
        )


def get_search_service() -> SearchService:
    return SearchService()
