"""Deterministic MockAwardProvider tests."""

from __future__ import annotations

from datetime import UTC, datetime

from app.models import Cabin, CashOffer, NormalizedItinerary, SearchRequest, Segment
from app.providers.mock import MockAwardProvider
from app.providers.pointsme_stub import PointsMeConnector


def _request() -> SearchRequest:
    seg = Segment(
        origin="JFK",
        destination="LAX",
        dep_local=datetime(2026, 9, 1, 8, 0, tzinfo=UTC),
        arr_local=datetime(2026, 9, 1, 11, 15, tzinfo=UTC),
        marketing_carrier="AA",
        operating_carrier="AA",
        flight_number="AA100",
    )
    itin = NormalizedItinerary(
        segments=[seg],
        cabin=Cabin.ECONOMY,
        stops=0,
        duration_minutes=375,
        passenger_count=1,
        host_id="google_flights",
    )
    cash = CashOffer(
        amount=412.0,
        currency="USD",
        itinerary=itin,
        observed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC),
    )
    return SearchRequest(itinerary=itin, cash=cash)


def test_mock_provider_is_deterministic():
    provider = MockAwardProvider(observed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC))
    a = provider.search_awards(_request())
    b = provider.search_awards(_request())
    assert len(a) == 1 and len(b) == 1
    assert a[0].model_dump(mode="json") == b[0].model_dump(mode="json")
    assert a[0].provider_id == "mock"
    assert a[0].verification_status.value == "ESTIMATED"
    assert a[0].points > 0
    assert a[0].booking_link is not None


def test_mock_provider_capabilities():
    caps = MockAwardProvider().capabilities
    assert caps.live_enabled is False
    assert caps.verification_quality == "estimated"
    assert "origin" in caps.supported_search_fields
    assert caps.deep_link_support is True


def test_pointsme_stub_returns_empty_and_disabled():
    stub = PointsMeConnector(enabled=False)
    assert stub.search_awards(_request()) == []
    assert stub.capabilities.live_enabled is False
    assert stub.health()["blocker"] == "B-PM-001"


def test_different_routes_yield_different_points():
    provider = MockAwardProvider(observed_at=datetime(2026, 8, 1, 12, 0, tzinfo=UTC))
    req_a = _request()
    req_b = _request()
    req_b.itinerary.segments[0].destination = "SFO"
    req_b.itinerary.segments[0].flight_number = "AA200"
    pa = provider.search_awards(req_a)[0].points
    pb = provider.search_awards(req_b)[0].points
    assert pa != pb
