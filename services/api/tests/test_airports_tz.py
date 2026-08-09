"""Offline airport timezone lookup tests."""

from __future__ import annotations

from datetime import UTC, datetime

from app.airports_tz import (
    collect_unknown_airports,
    has_timezone,
    lookup_timezone,
    to_airport_local,
)


def test_major_hubs_have_timezones():
    assert lookup_timezone("JFK") == "America/New_York"
    assert lookup_timezone("LAX") == "America/Los_Angeles"
    assert lookup_timezone("LHR") == "Europe/London"
    assert lookup_timezone("jfk") == "America/New_York"


def test_unknown_airport_fail_closed():
    assert lookup_timezone("QQQ") is None
    assert has_timezone("QQQ") is False
    assert collect_unknown_airports("JFK", "QQQ", "LAX") == ["QQQ"]


def test_same_utc_instant_different_local_by_airport():
    utc = datetime(2026, 9, 1, 18, 0, tzinfo=UTC)
    jfk_local = to_airport_local(utc, "JFK")
    lax_local = to_airport_local(utc, "LAX")
    assert jfk_local == datetime(2026, 9, 1, 14, 0)
    assert lax_local == datetime(2026, 9, 1, 11, 0)
    assert jfk_local != lax_local
