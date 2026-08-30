"""
Store for user-imported award availability (Mode B).

Persisted under Settings.data_dir so imports survive an API restart.
Search jobs stay ephemeral (ADR-011).
"""

from __future__ import annotations

from pathlib import Path
from threading import Lock

from app.config import get_settings
from app.models import AwardOffer, ManualAwardImport
from app.persist import read_json, write_json


class ImportStore:
    def __init__(self, path: Path | None = None) -> None:
        self._lock = Lock()
        self._path = path
        self._offers: list[AwardOffer] = []
        self._raw: list[ManualAwardImport] = []
        self._load()

    def _file(self) -> Path:
        return self._path or get_settings().data_file("imports.json")

    def _load(self) -> None:
        payload = read_json(self._file())
        if not isinstance(payload, dict):
            return
        self._raw = [ManualAwardImport.model_validate(row) for row in payload.get("raw", [])]
        self._offers = [AwardOffer.model_validate(row) for row in payload.get("offers", [])]

    def _save(self) -> None:
        write_json(
            self._file(),
            {
                "raw": [row.model_dump(mode="json") for row in self._raw],
                "offers": [row.model_dump(mode="json") for row in self._offers],
            },
        )

    def add(self, offers: list[AwardOffer], raw: list[ManualAwardImport]) -> int:
        with self._lock:
            self._offers.extend(offers)
            self._raw.extend(raw)
            self._save()
            return len(self._offers)

    def replace(self, offers: list[AwardOffer], raw: list[ManualAwardImport]) -> int:
        with self._lock:
            self._offers = list(offers)
            self._raw = list(raw)
            self._save()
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
            self._save()
            return removed


_STORE = ImportStore()


def get_import_store() -> ImportStore:
    return _STORE
