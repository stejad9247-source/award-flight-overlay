"""
In-memory store for user-imported award availability (Mode B).

Ephemeral like the search store: durable persistence arrives with P2-T5. The
data here is user-owned, so the store also backs export and delete (P2-T7).
"""

from __future__ import annotations

from threading import Lock

from app.models import AwardOffer, ManualAwardImport


class ImportStore:
    def __init__(self) -> None:
        self._lock = Lock()
        self._offers: list[AwardOffer] = []
        self._raw: list[ManualAwardImport] = []

    def add(self, offers: list[AwardOffer], raw: list[ManualAwardImport]) -> int:
        with self._lock:
            self._offers.extend(offers)
            self._raw.extend(raw)
            return len(self._offers)

    def replace(self, offers: list[AwardOffer], raw: list[ManualAwardImport]) -> int:
        with self._lock:
            self._offers = list(offers)
            self._raw = list(raw)
            return len(self._offers)

    def all_offers(self) -> list[AwardOffer]:
        with self._lock:
            return list(self._offers)

    def all_raw(self) -> list[ManualAwardImport]:
        with self._lock:
            return list(self._raw)

    def count(self) -> int:
        with self._lock:
            return len(self._offers)

    def clear(self) -> int:
        with self._lock:
            removed = len(self._offers)
            self._offers = []
            self._raw = []
            return removed


_STORE = ImportStore()


def get_import_store() -> ImportStore:
    return _STORE
