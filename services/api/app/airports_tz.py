"""Offline airport timezone lookup (fail closed when unknown)."""

from __future__ import annotations

from datetime import datetime
from functools import lru_cache
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import airportsdata

# Curated overrides for synthetic / fixture-only codes not in airportsdata.
# Real IATA codes should come from the offline package.
_CURATED_TZ: dict[str, str] = {
    # Intentionally empty of fake codes — unknown codes fail closed.
}


@lru_cache(maxsize=1)
def _iata_table() -> dict[str, dict]:
    return airportsdata.load("IATA")


def lookup_timezone(iata: str) -> str | None:
    """Return IANA timezone name for an IATA code, or None if unknown."""
    code = (iata or "").strip().upper()
    if not code or len(code) != 3:
        return None
    if code in _CURATED_TZ:
        return _CURATED_TZ[code]
    row = _iata_table().get(code)
    if not row:
        return None
    tz = row.get("tz")
    if not tz or not isinstance(tz, str):
        return None
    return tz


def has_timezone(iata: str) -> bool:
    return lookup_timezone(iata) is not None


def zoneinfo_for(iata: str) -> ZoneInfo | None:
    name = lookup_timezone(iata)
    if name is None:
        return None
    try:
        return ZoneInfo(name)
    except ZoneInfoNotFoundError:
        return None


def to_airport_local(utc_dt: datetime, iata: str) -> datetime | None:
    """Convert an aware/naive-UTC datetime to naive airport-local wall time."""
    zi = zoneinfo_for(iata)
    if zi is None:
        return None
    if utc_dt.tzinfo is None:
        utc_dt = utc_dt.replace(tzinfo=ZoneInfo("UTC"))
    local = utc_dt.astimezone(zi)
    return local.replace(tzinfo=None)


def resolve_local_departure(
    *,
    origin_iata: str,
    dep_local: datetime,
    dep_utc: datetime | None,
) -> tuple[datetime | None, str]:
    """
    Resolve departure as airport-local naive datetime.

    Prefer dep_utc + offline TZ when UTC is present so comparisons do not assume UTC≈local.
    Returns (local_dt | None, signal).
    """
    code = origin_iata.strip().upper()
    tz_name = lookup_timezone(code)
    if tz_name is None:
        return None, f"airport_tz unknown ({code})"

    if dep_utc is not None:
        local = to_airport_local(dep_utc, code)
        if local is None:
            return None, f"airport_tz unusable ({code})"
        return local, f"dep_local via {code} tz {tz_name} from dep_utc"

    # Already local wall clock; still require known TZ for MATCHED eligibility.
    local = dep_local.replace(tzinfo=None)
    return local, f"dep_local as provided for {code} (tz {tz_name} known)"


def collect_unknown_airports(*iata_codes: str) -> list[str]:
    unknown: list[str] = []
    seen: set[str] = set()
    for raw in iata_codes:
        code = (raw or "").strip().upper()
        if not code or code in seen:
            continue
        seen.add(code)
        if not has_timezone(code):
            unknown.append(code)
    return unknown
