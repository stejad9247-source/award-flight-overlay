"""Search-request normalization and validation.

Assumptions (P2-T1):
- Airport/metro codes are 3-letter IATA-style tokens; case-insensitive; stored uppercase.
- Metro codes (e.g. NYC) are accepted as opaque 3-letter codes; no expansion to airports yet.
- Dates are calendar dates in the traveler's search sense (not shifted by timezone).
- Timestamps on mock segments use naive local datetimes labeled as airport-local;
  dep_utc/arr_utc are set by assuming the local clock equals UTC for synthetic fixtures
  (documented limitation until a real airport TZ table exists).
- Cabin aliases: economy/coach/y -> economy; premium_economy/w/premium -> premium_economy;
  business/j/business_class -> business; first/f/first_class -> first.
- Trip type: one_way forbids return_date; round_trip requires return_date >= departure_date.
- passenger_count and min_award_seats are integers 1..9; min_award_seats may exceed
  passenger_count (searching for more seats than passengers is allowed).
- Transferable currencies and preferred programs are lower_snake identifiers
  (e.g. amex_mr, aa_aadvantage); spaces become underscores; case folded.
- Points/fees normalization for offers is performed by MockAwardProvider (non-negative ints/floats,
  ISO-4217 uppercase tax currency).
"""

from __future__ import annotations

import re

from app.errors import AppError
from app.models import (
    Cabin,
    CreateSearchRequest,
    DepartureTimeWindow,
    NormalizedSearchRequest,
    TripType,
)

_CODE_RE = re.compile(r"^[A-Za-z]{3}$")

_CABIN_ALIASES: dict[str, Cabin] = {
    "economy": Cabin.ECONOMY,
    "coach": Cabin.ECONOMY,
    "y": Cabin.ECONOMY,
    "premium_economy": Cabin.PREMIUM_ECONOMY,
    "premium-economy": Cabin.PREMIUM_ECONOMY,
    "premium": Cabin.PREMIUM_ECONOMY,
    "w": Cabin.PREMIUM_ECONOMY,
    "business": Cabin.BUSINESS,
    "business_class": Cabin.BUSINESS,
    "j": Cabin.BUSINESS,
    "first": Cabin.FIRST,
    "first_class": Cabin.FIRST,
    "f": Cabin.FIRST,
}


def _norm_code(value: str, field: str) -> str:
    code = (value or "").strip().upper()
    if not _CODE_RE.match(code):
        raise AppError(
            "INVALID_AIRPORT_CODE",
            f"{field} must be a 3-letter airport or metro code",
            details={"field": field, "value": value},
        )
    return code


def _norm_cabin(value: str) -> Cabin:
    key = (value or "").strip().lower().replace(" ", "_")
    cabin = _CABIN_ALIASES.get(key)
    if cabin is None:
        raise AppError(
            "UNSUPPORTED_CABIN",
            f"Unsupported cabin '{value}'",
            details={"field": "cabin", "value": value, "allowed": sorted(set(_CABIN_ALIASES))},
        )
    return cabin


def _norm_identifier(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", value.strip().lower()).strip("_")


def _norm_window(window: DepartureTimeWindow | None) -> DepartureTimeWindow | None:
    if window is None:
        return None
    earliest = window.earliest_local
    latest = window.latest_local
    if earliest and latest and earliest > latest:
        raise AppError(
            "INVALID_TIME_WINDOW",
            "departure_time_window.earliest_local must be <= latest_local",
            details={"earliest_local": str(earliest), "latest_local": str(latest)},
        )
    return DepartureTimeWindow(earliest_local=earliest, latest_local=latest)


def normalize_search_request(raw: CreateSearchRequest) -> NormalizedSearchRequest:
    origin = _norm_code(raw.origin, "origin")
    destination = _norm_code(raw.destination, "destination")
    if origin == destination:
        raise AppError(
            "INVALID_ROUTE",
            "origin and destination must differ",
            details={"origin": origin, "destination": destination},
        )

    if raw.passenger_count < 1 or raw.passenger_count > 9:
        raise AppError(
            "INVALID_PASSENGER_COUNT",
            "passenger_count must be between 1 and 9",
            details={"passenger_count": raw.passenger_count},
        )
    if raw.min_award_seats < 1 or raw.min_award_seats > 9:
        raise AppError(
            "INVALID_MIN_AWARD_SEATS",
            "min_award_seats must be between 1 and 9",
            details={"min_award_seats": raw.min_award_seats},
        )

    if raw.trip_type == TripType.ONE_WAY:
        if raw.return_date is not None:
            raise AppError(
                "INVALID_TRIP_COMBINATION",
                "one_way searches must not include return_date",
                details={"trip_type": raw.trip_type.value, "return_date": str(raw.return_date)},
            )
        return_date = None
    else:
        if raw.return_date is None:
            raise AppError(
                "INVALID_TRIP_COMBINATION",
                "round_trip searches require return_date",
                details={"trip_type": raw.trip_type.value},
            )
        if raw.return_date < raw.departure_date:
            raise AppError(
                "INVALID_DATE_RANGE",
                "return_date must be on or after departure_date",
                details={
                    "departure_date": str(raw.departure_date),
                    "return_date": str(raw.return_date),
                },
            )
        return_date = raw.return_date

    currencies = [_norm_identifier(c) for c in raw.transferable_currencies if c.strip()]
    programs = [_norm_identifier(p) for p in raw.preferred_programs if p.strip()]

    return NormalizedSearchRequest(
        origin=origin,
        destination=destination,
        departure_date=raw.departure_date,
        return_date=return_date,
        trip_type=raw.trip_type,
        passenger_count=raw.passenger_count,
        cabin=_norm_cabin(raw.cabin),
        min_award_seats=raw.min_award_seats,
        departure_time_window=_norm_window(raw.departure_time_window),
        transferable_currencies=currencies,
        preferred_programs=programs,
    )
