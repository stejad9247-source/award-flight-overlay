"""User-owned imports and watches survive a process-equivalent reload."""

from __future__ import annotations

from datetime import UTC, date, datetime
from uuid import uuid4

from app.import_store import ImportStore
from app.models import Cabin, ManualAwardImport, Watch
from app.providers.manual_import import manual_import_to_offer
from app.watch_store import WatchStore


def _row() -> ManualAwardImport:
    return ManualAwardImport(
        origin="JFK",
        destination="LAX",
        departure_date=date(2026, 9, 16),
        program="aa_aadvantage",
        points=30000,
        taxes_fees=5.6,
        cabin=Cabin.ECONOMY,
        seats=2,
        dep_local=datetime(2026, 9, 16, 8, 0),
    )


def test_imports_reload_from_disk(tmp_path):
    path = tmp_path / "imports.json"
    first = ImportStore(path=path)
    row = _row()
    first.add([manual_import_to_offer(row, index=0)], [row])
    assert first.count() == 1

    reloaded = ImportStore(path=path)
    assert reloaded.count() == 1
    assert reloaded.all_raw()[0].program == "aa_aadvantage"
    assert reloaded.all_offers()[0].points == 30000


def test_watches_reload_from_disk(tmp_path):
    path = tmp_path / "watches.json"
    first = WatchStore(path=path)
    watch = Watch(
        watch_id=uuid4(),
        created_at=datetime(2026, 8, 30, 12, 0, tzinfo=UTC),
        origin="JFK",
        destination="LAX",
        start_date=date(2026, 9, 16),
        end_date=date(2026, 9, 18),
        cabin=Cabin.ECONOMY,
        passenger_count=1,
        min_award_seats=1,
        label="weekend",
        real_data_only=True,
    )
    first.add(watch)

    reloaded = WatchStore(path=path)
    loaded = reloaded.all()
    assert len(loaded) == 1
    assert loaded[0].watch_id == watch.watch_id
    assert loaded[0].label == "weekend"
    assert loaded[0].real_data_only is True


def test_corrupt_import_file_starts_empty(tmp_path):
    path = tmp_path / "imports.json"
    path.write_text("{not json", encoding="utf-8")
    store = ImportStore(path=path)
    assert store.count() == 0
    assert path.with_name("imports.json.corrupt").exists()
