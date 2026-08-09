"""Deterministic MockAwardProvider tests."""

from __future__ import annotations

from datetime import UTC, date, datetime

from app.models import Cabin, NormalizedSearchRequest, TripType
from app.providers.mock import MockAwardProvider
from app.providers.pointsme_stub import PointsMeConnector


def _req(**overrides) -> NormalizedSearchRequest:
    base = dict(
        origin="JFK",
        destination="LAX",
        departure_date=date(2026, 9, 1),
        return_date=None,
        trip_type=TripType.ONE_WAY,
        passenger_count=1,
        cabin=Cabin.ECONOMY,
        min_award_seats=1,
        transferable_currencies=["amex_mr"],
        preferred_programs=["aa_aadvantage"],
    )
    base.update(overrides)
    return NormalizedSearchRequest(**base)


def test_mock_provider_is_deterministic():
    provider = MockAwardProvider(observed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC))
    a = provider.search_awards(_req())
    b = provider.search_awards(_req())
    assert len(a) == 1 and len(b) == 1
    assert a[0].model_dump(mode="json") == b[0].model_dump(mode="json")
    assert a[0].verification_status.value == "ESTIMATED"
    assert a[0].match.verdict.value == "POSSIBLE_MATCH"
    assert "never yields MATCHED" in a[0].match.explanation
    assert a[0].provenance.ingest_method == "mock"


def test_mock_no_results_destination():
    provider = MockAwardProvider()
    assert provider.search_awards(_req(destination="ZZZ")) == []


def test_pointsme_stub_returns_empty():
    stub = PointsMeConnector(enabled=False)
    assert stub.search_awards(_req()) == []
    assert stub.capabilities.live_enabled is False
