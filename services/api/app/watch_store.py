"""In-memory watchlist storage (ephemeral until P2-T5 persistence)."""

from __future__ import annotations

from datetime import datetime
from threading import Lock
from uuid import UUID

from app.errors import AppError
from app.models import Watch


class WatchStore:
    def __init__(self) -> None:
        self._lock = Lock()
        self._watches: dict[UUID, Watch] = {}

    def add(self, watch: Watch) -> Watch:
        with self._lock:
            self._watches[watch.watch_id] = watch
            return watch

    def get(self, watch_id: UUID) -> Watch:
        with self._lock:
            watch = self._watches.get(watch_id)
        if watch is None:
            raise AppError(
                "NOT_FOUND",
                "Watch not found",
                status_code=404,
                details={"watch_id": str(watch_id)},
            )
        return watch

    def all(self) -> list[Watch]:
        with self._lock:
            return sorted(self._watches.values(), key=lambda w: w.created_at)

    def mark_checked(
        self,
        watch_id: UUID,
        *,
        checked_at: datetime,
        triggered: bool,
    ) -> None:
        with self._lock:
            watch = self._watches.get(watch_id)
            if watch is None:
                return
            watch.last_checked_at = checked_at
            if triggered:
                watch.last_triggered_at = checked_at

    def delete(self, watch_id: UUID) -> None:
        with self._lock:
            if self._watches.pop(watch_id, None) is None:
                raise AppError(
                    "NOT_FOUND",
                    "Watch not found",
                    status_code=404,
                    details={"watch_id": str(watch_id)},
                )

    def clear(self) -> int:
        with self._lock:
            removed = len(self._watches)
            self._watches.clear()
            return removed


_STORE = WatchStore()


def get_watch_store() -> WatchStore:
    return _STORE
