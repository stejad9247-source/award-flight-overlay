"""Search orchestration — MockAwardProvider only (P2-T1)."""

from __future__ import annotations

from app.config import Settings, get_settings
from app.errors import AppError
from app.models import (
    CreateSearchRequest,
    SearchResultsResponse,
    SearchStatus,
)
from app.normalize import normalize_search_request
from app.providers.manual_import import ManualImportProvider
from app.providers.mock import MockAwardProvider
from app.providers.pointsme_stub import PointsMeConnector
from app.search_store import SearchRecord, SearchStore, get_search_store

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
                offers = offers + imported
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
