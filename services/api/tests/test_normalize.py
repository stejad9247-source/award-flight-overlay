"""Normalization unit tests."""

from __future__ import annotations

from datetime import date

import pytest

from app.errors import AppError
from app.models import CreateSearchRequest, TripType
from app.normalize import normalize_search_request


def test_normalizes_codes_cabin_and_programs():
    raw = CreateSearchRequest(
        origin="jfk",
        destination="lax",
        departure_date=date(2026, 9, 1),
        trip_type=TripType.ONE_WAY,
        cabin="Business",
        transferable_currencies=["Amex MR"],
        preferred_programs=["AA AAdvantage"],
    )
    norm = normalize_search_request(raw)
    assert norm.origin == "JFK"
    assert norm.destination == "LAX"
    assert norm.cabin.value == "business"
    assert norm.transferable_currencies == ["amex_mr"]
    assert norm.preferred_programs == ["aa_aadvantage"]


def test_rejects_invalid_airport():
    raw = CreateSearchRequest(
        origin="JF",
        destination="LAX",
        departure_date=date(2026, 9, 1),
        trip_type=TripType.ONE_WAY,
    )
    with pytest.raises(AppError) as exc:
        normalize_search_request(raw)
    assert exc.value.code == "INVALID_AIRPORT_CODE"


def test_rejects_one_way_with_return():
    raw = CreateSearchRequest(
        origin="JFK",
        destination="LAX",
        departure_date=date(2026, 9, 1),
        return_date=date(2026, 9, 8),
        trip_type=TripType.ONE_WAY,
    )
    with pytest.raises(AppError) as exc:
        normalize_search_request(raw)
    assert exc.value.code == "INVALID_TRIP_COMBINATION"


def test_rejects_round_trip_without_return():
    raw = CreateSearchRequest(
        origin="JFK",
        destination="LAX",
        departure_date=date(2026, 9, 1),
        trip_type=TripType.ROUND_TRIP,
    )
    with pytest.raises(AppError) as exc:
        normalize_search_request(raw)
    assert exc.value.code == "INVALID_TRIP_COMBINATION"


def test_rejects_return_before_departure():
    raw = CreateSearchRequest(
        origin="JFK",
        destination="LAX",
        departure_date=date(2026, 9, 10),
        return_date=date(2026, 9, 1),
        trip_type=TripType.ROUND_TRIP,
    )
    with pytest.raises(AppError) as exc:
        normalize_search_request(raw)
    assert exc.value.code == "INVALID_DATE_RANGE"
