"""Ephemeral in-memory search job store (P2-T1).

State is process-local and short-lived. It will be replaced by persisted search
jobs (Postgres) in a later phase. Not safe for multi-worker production use.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from threading import Lock
from uuid import UUID, uuid4

from app.errors import AppError
from app.models import (
    AwardOffer,
    NormalizedSearchRequest,
    SearchResponse,
    SearchStatus,
)


@dataclass
class SearchRecord:
    search_id: UUID
    status: SearchStatus
    created_at: datetime
    completed_at: datetime | None
    request: NormalizedSearchRequest
    provider_ids: list[str]
    offers: list[AwardOffer] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    error_code: str | None = None
    error_message: str | None = None
    idempotency_key: str | None = None

    def to_response(self) -> SearchResponse:
        return SearchResponse(
            search_id=self.search_id,
            status=self.status,
            created_at=self.created_at,
            completed_at=self.completed_at,
            request=self.request,
            provider_ids=self.provider_ids,
            result_count=len(self.offers),
            error_code=self.error_code,
            error_message=self.error_message,
            notes=list(self.notes),
        )


class SearchStore:
    def __init__(self) -> None:
        self._by_id: dict[UUID, SearchRecord] = {}
        self._by_idem: dict[str, UUID] = {}
        self._lock = Lock()

    def clear(self) -> None:
        with self._lock:
            self._by_id.clear()
            self._by_idem.clear()

    def get(self, search_id: UUID) -> SearchRecord:
        with self._lock:
            rec = self._by_id.get(search_id)
            if rec is None:
                raise AppError(
                    "SEARCH_NOT_FOUND",
                    f"Search {search_id} not found (ephemeral in-memory store)",
                    status_code=404,
                    details={"search_id": str(search_id)},
                )
            return rec

    def get_by_idempotency(self, key: str) -> SearchRecord | None:
        with self._lock:
            sid = self._by_idem.get(key)
            if sid is None:
                return None
            return self._by_id.get(sid)

    def create(
        self,
        request: NormalizedSearchRequest,
        *,
        provider_ids: list[str],
        idempotency_key: str | None = None,
    ) -> SearchRecord:
        with self._lock:
            if idempotency_key and idempotency_key in self._by_idem:
                existing = self._by_id[self._by_idem[idempotency_key]]
                return existing
            search_id = uuid4()
            now = datetime.now(UTC)
            rec = SearchRecord(
                search_id=search_id,
                status=SearchStatus.COMPLETED,  # placeholder; service sets final
                created_at=now,
                completed_at=None,
                request=request,
                provider_ids=provider_ids,
                idempotency_key=idempotency_key,
            )
            self._by_id[search_id] = rec
            if idempotency_key:
                self._by_idem[idempotency_key] = search_id
            return rec

    def finalize(
        self,
        search_id: UUID,
        *,
        status: SearchStatus,
        offers: list[AwardOffer],
        notes: list[str],
        error_code: str | None = None,
        error_message: str | None = None,
    ) -> SearchRecord:
        with self._lock:
            rec = self._by_id[search_id]
            rec.status = status
            rec.offers = offers
            rec.notes = notes
            rec.error_code = error_code
            rec.error_message = error_message
            rec.completed_at = datetime.now(UTC)
            return rec


_STORE = SearchStore()


def get_search_store() -> SearchStore:
    return _STORE
