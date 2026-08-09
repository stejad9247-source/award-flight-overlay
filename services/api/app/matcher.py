"""Explainable host↔award itinerary matcher (P2-T2)."""

from __future__ import annotations

from datetime import datetime

from app.airports_tz import collect_unknown_airports, resolve_local_departure
from app.models import (
    AwardOffer,
    Cabin,
    MatchResult,
    MatchVerdict,
    NormalizedItinerary,
    Segment,
)

# ADR-006 windows (minutes)
WINDOW_WITH_FLIGHT_NUMBER_MIN = 30
WINDOW_WITHOUT_FLIGHT_NUMBER_MIN = 60


def _norm_flight(num: str | None) -> str | None:
    if num is None:
        return None
    cleaned = "".join(ch for ch in num.upper() if ch.isalnum())
    return cleaned or None


def _norm_carrier(code: str | None) -> str | None:
    if code is None:
        return None
    cleaned = code.strip().upper()
    return cleaned or None


def _airport_sequence(segments: list[Segment]) -> list[str]:
    if not segments:
        return []
    seq = [segments[0].origin.upper()]
    for seg in segments:
        seq.append(seg.destination.upper())
    return seq


def _connecting_airports(segments: list[Segment]) -> list[str]:
    """Intermediate airports (destination of leg i must equal origin of leg i+1)."""
    return [seg.destination.upper() for seg in segments[:-1]]


def _itinerary_airports(itin: NormalizedItinerary) -> list[str]:
    codes: list[str] = []
    for seg in itin.segments:
        codes.append(seg.origin)
        codes.append(seg.destination)
    return codes


def offer_as_itinerary(offer: AwardOffer) -> NormalizedItinerary:
    stops = max(len(offer.segments) - 1, 0)
    return NormalizedItinerary(
        segments=offer.segments,
        cabin=offer.cabin,
        stops=stops,
        passenger_count=1,
        host_id=offer.provider_id,
    )


def _resolve_dep(
    seg: Segment,
    *,
    label: str,
    signals: list[str],
) -> datetime | None:
    local, signal = resolve_local_departure(
        origin_iata=seg.origin,
        dep_local=seg.dep_local,
        dep_utc=seg.dep_utc,
    )
    signals.append(f"{label}: {signal}")
    return local


def _resolve_arr(
    seg: Segment,
    *,
    label: str,
    signals: list[str],
) -> datetime | None:
    # Arrival uses destination airport TZ when UTC present.
    from app.airports_tz import lookup_timezone, to_airport_local

    dest = seg.destination.upper()
    tz_name = lookup_timezone(dest)
    if tz_name is None:
        signals.append(f"{label}: airport_tz unknown ({dest})")
        return None
    if seg.arr_utc is not None:
        local = to_airport_local(seg.arr_utc, dest)
        signals.append(f"{label}: arr_local via {dest} tz {tz_name} from arr_utc")
        return local
    signals.append(f"{label}: arr_local as provided for {dest} (tz {tz_name} known)")
    return seg.arr_local.replace(tzinfo=None)


def _result(
    verdict: MatchVerdict,
    confidence: float,
    signals: list[str],
    *,
    tz_unknown: bool,
) -> MatchResult:
    # Fail closed: unknown airport TZ may never yield MATCHED.
    if tz_unknown and verdict == MatchVerdict.MATCHED:
        signals = [
            *signals,
            "verdict capped to POSSIBLE_MATCH (unknown airport timezone)",
        ]
        verdict = MatchVerdict.POSSIBLE_MATCH
        confidence = min(confidence, 0.65)
    explanation = "; ".join(signals)
    return MatchResult(
        verdict=verdict,
        confidence=round(confidence, 4),
        explanation=explanation,
        signals=list(signals),
    )


def match_itineraries(
    host: NormalizedItinerary,
    candidate: NormalizedItinerary,
    *,
    cabin_flexible: bool = False,
) -> MatchResult:
    """
    Compare host itinerary to a candidate (award) itinerary.

    Scoring decisions (ADR-006 + ADR-013):
    - Hard filter failures → NO_MATCH.
    - Exact operating flight number + within ±30 local minutes → may be MATCHED.
    - No flight number + within ±60 local minutes → POSSIBLE_MATCH only
      (time proximity alone never yields MATCHED).
    - Unknown airport TZ → never MATCHED (cap POSSIBLE_MATCH).
    """
    signals: list[str] = []
    unknown = collect_unknown_airports(
        *_itinerary_airports(host),
        *_itinerary_airports(candidate),
    )
    tz_unknown = bool(unknown)
    if tz_unknown:
        signals.append(f"airport_tz unknown ({', '.join(unknown)}); fail-closed cap POSSIBLE_MATCH")
    else:
        signals.append("airport_tz known for all itinerary airports")

    host_segs = host.segments
    cand_segs = candidate.segments

    # --- Hard filters ---
    host_origin = host_segs[0].origin.upper()
    host_dest = host_segs[-1].destination.upper()
    cand_origin = cand_segs[0].origin.upper()
    cand_dest = cand_segs[-1].destination.upper()

    if host_origin != cand_origin or host_dest != cand_dest:
        signals.append(
            f"origin/destination mismatch host {host_origin}-{host_dest} vs "
            f"candidate {cand_origin}-{cand_dest}"
        )
        return _result(MatchVerdict.NO_MATCH, 0.05, signals, tz_unknown=tz_unknown)
    signals.append(f"origin/destination match {host_origin}-{host_dest}")

    if len(host_segs) != len(cand_segs):
        signals.append(f"segment_count mismatch {len(host_segs)} vs {len(cand_segs)}")
        return _result(MatchVerdict.NO_MATCH, 0.08, signals, tz_unknown=tz_unknown)
    signals.append(f"segment_count match {len(host_segs)}")

    host_conn = _connecting_airports(host_segs)
    cand_conn = _connecting_airports(cand_segs)
    if host_conn != cand_conn:
        signals.append(f"airport sequence mismatch connections {host_conn} vs {cand_conn}")
        return _result(MatchVerdict.NO_MATCH, 0.1, signals, tz_unknown=tz_unknown)
    host_seq = _airport_sequence(host_segs)
    cand_seq = _airport_sequence(cand_segs)
    if host_seq != cand_seq:
        signals.append(f"airport sequence mismatch {host_seq} vs {cand_seq}")
        return _result(MatchVerdict.NO_MATCH, 0.1, signals, tz_unknown=tz_unknown)
    signals.append(f"airport sequence match {host_seq}")

    if host.cabin != candidate.cabin:
        if cabin_flexible:
            signals.append(
                f"cabin mismatch {host.cabin.value} vs {candidate.cabin.value} "
                "(flexible=true; soft)"
            )
        else:
            signals.append(f"cabin mismatch {host.cabin.value} vs {candidate.cabin.value}")
            return _result(MatchVerdict.NO_MATCH, 0.12, signals, tz_unknown=tz_unknown)
    else:
        signals.append(f"cabin match {host.cabin.value}")

    # Local departure date at origin (first segment)
    host_dep = _resolve_dep(host_segs[0], label="host_dep", signals=signals)
    cand_dep = _resolve_dep(cand_segs[0], label="candidate_dep", signals=signals)
    if host_dep is None or cand_dep is None:
        # Cannot evaluate date/time hard filter safely → fail closed.
        signals.append("travel_date/time unresolved due to missing airport timezone")
        return _result(MatchVerdict.POSSIBLE_MATCH, 0.35, signals, tz_unknown=True)

    if host_dep.date() != cand_dep.date():
        signals.append(
            f"travel_date mismatch local {host_dep.date().isoformat()} vs "
            f"{cand_dep.date().isoformat()}"
        )
        return _result(MatchVerdict.NO_MATCH, 0.15, signals, tz_unknown=tz_unknown)
    signals.append(f"travel_date match local {host_dep.date().isoformat()}")

    # --- Soft signals: flight number + time window ---
    host_fn = _norm_flight(host_segs[0].flight_number)
    cand_fn = _norm_flight(cand_segs[0].flight_number)
    dep_delta_min = abs(int((host_dep - cand_dep).total_seconds() // 60))

    # Carrier: prefer operating when known
    host_op = _norm_carrier(host_segs[0].operating_carrier)
    cand_op = _norm_carrier(cand_segs[0].operating_carrier)
    host_mkt = _norm_carrier(host_segs[0].marketing_carrier)
    cand_mkt = _norm_carrier(cand_segs[0].marketing_carrier)

    carrier_ok = False
    if host_op and cand_op and host_op == cand_op:
        carrier_ok = True
        signals.append(f"operating_carrier match ({host_op})")
        if host_mkt and cand_mkt and host_mkt != cand_mkt:
            signals.append(
                f"codeshare: marketing differs host {host_mkt} vs candidate {cand_mkt}; "
                f"matched on operating {host_op}"
            )
    elif host_op and cand_op and host_op != cand_op:
        signals.append(f"operating_carrier mismatch {host_op} vs {cand_op}")
    elif host_mkt and cand_mkt and host_mkt == cand_mkt:
        carrier_ok = True
        signals.append(f"marketing_carrier match ({host_mkt}); operating unknown")
    else:
        signals.append("carrier inconclusive (missing codes)")

    # Arrival corroboration (secondary)
    host_arr = _resolve_arr(host_segs[-1], label="host_arr", signals=signals)
    cand_arr = _resolve_arr(cand_segs[-1], label="candidate_arr", signals=signals)
    arrival_bonus = 0.0
    if host_arr is not None and cand_arr is not None:
        arr_delta = abs(int((host_arr - cand_arr).total_seconds() // 60))
        if arr_delta <= 60:
            arrival_bonus = 0.05
            signals.append(f"arrival_time corroborates (Δ{arr_delta} min ≤ 60)")
        else:
            signals.append(f"arrival_time weak (Δ{arr_delta} min > 60); not hard fail")
    else:
        signals.append("arrival_time skipped (timezone unresolved)")

    if host_fn and cand_fn:
        if host_fn == cand_fn:
            signals.append(f"flight_number exact ({host_fn})")
            if dep_delta_min <= WINDOW_WITH_FLIGHT_NUMBER_MIN:
                signals.append(
                    f"departure_time Δ{dep_delta_min} min within "
                    f"±{WINDOW_WITH_FLIGHT_NUMBER_MIN} window"
                )
                conf = 0.9 + arrival_bonus
                if carrier_ok:
                    conf = min(conf + 0.03, 0.99)
                return _result(MatchVerdict.MATCHED, conf, signals, tz_unknown=tz_unknown)
            signals.append(
                f"departure_time Δ{dep_delta_min} min outside "
                f"±{WINDOW_WITH_FLIGHT_NUMBER_MIN} window"
            )
            return _result(MatchVerdict.NO_MATCH, 0.25, signals, tz_unknown=tz_unknown)
        signals.append(f"flight_number mismatch {host_fn} vs {cand_fn}")
        return _result(MatchVerdict.NO_MATCH, 0.2, signals, tz_unknown=tz_unknown)

    # No flight number on one or both sides — time alone cannot MATCHED (ADR-006).
    signals.append(
        f"flight_number absent (host={host_fn or 'none'}, candidate={cand_fn or 'none'})"
    )
    if dep_delta_min <= WINDOW_WITHOUT_FLIGHT_NUMBER_MIN:
        signals.append(
            f"departure_time Δ{dep_delta_min} min within ±{WINDOW_WITHOUT_FLIGHT_NUMBER_MIN} window"
        )
        signals.append(
            "verdict POSSIBLE_MATCH: time proximity without flight number "
            "never yields MATCHED (ADR-006)"
        )
        conf = 0.55 + arrival_bonus
        if carrier_ok:
            conf += 0.05
        return _result(MatchVerdict.POSSIBLE_MATCH, min(conf, 0.7), signals, tz_unknown=tz_unknown)

    signals.append(
        f"departure_time Δ{dep_delta_min} min outside ±{WINDOW_WITHOUT_FLIGHT_NUMBER_MIN} window"
    )
    return _result(MatchVerdict.NO_MATCH, 0.18, signals, tz_unknown=tz_unknown)


def match_offer(
    host: NormalizedItinerary,
    offer: AwardOffer,
    *,
    cabin_flexible: bool = False,
) -> MatchResult:
    return match_itineraries(host, offer_as_itinerary(offer), cabin_flexible=cabin_flexible)


def match_offers(
    host: NormalizedItinerary,
    offers: list[AwardOffer],
    *,
    cabin_flexible: bool = False,
) -> list[tuple[str, MatchResult]]:
    return [
        (offer.offer_id, match_offer(host, offer, cabin_flexible=cabin_flexible))
        for offer in offers
    ]


# Re-export Cabin for callers that build itineraries in tests.
__all__ = [
    "WINDOW_WITH_FLIGHT_NUMBER_MIN",
    "WINDOW_WITHOUT_FLIGHT_NUMBER_MIN",
    "match_itineraries",
    "match_offer",
    "match_offers",
    "offer_as_itinerary",
    "Cabin",
]
