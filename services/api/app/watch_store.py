"""Watchlist storage. Persisted under Settings.data_dir until P2-T5 Postgres."""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from threading import Lock
from uuid import UUID

from app.config import get_settings
from app.errors import AppError
from app.models import Watch
from app.persist import read_json, write_json


class WatchStore:
    def __init__(self, path: Path | None = None) -> None:
        self._lock = Lock()
        self._path = path
        self._watches: dict[UUID, Watch] = {}
        self._load()

    def _file(self) -> Path:
        return self._path or get_settings().data_file("watches.json")

    def _dump_locked(self) -> None:
        write_json(
            self._file(),
            [
                w.model_dump(mode="json")
                for w in sorted(self._watches.values(), key=lambda item: item.created_at)
            ],
        )

    def _load(self) -> None:
        payload = read_json(self._file())
        if not isinstance(payload, list):
            return
        self._watches = {}
        for row in payload:
            watch = Watch.model_validate(row)
            self._watches[watch.watch_id] = watch

    def add(self, watch: Watch) -> Watch:
        with self._lock:
            self._watches[watch.watch_id] = watch
            self._dump_locked()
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
            self._dump_locked()

    def delete(self, watch_id: UUID) -> None:
        with self._lock:
            if self._watches.pop(watch_id, None) is None:
                raise AppError(
                    "NOT_FOUND",
                    "Watch not found",
                    status_code=404,
                    details={"watch_id": str(watch_id)},
                )
            self._dump_locked()

    def clear(self) -> int:
        with self._lock:
            removed = len(self._watches)
            self._watches.clear()
            self._dump_locked()
            return removed


_STORE = WatchStore()


def get_watch_store() -> WatchStore:
    return _STORE
