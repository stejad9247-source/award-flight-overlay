"""
Watchlist evaluation.

Checks run on demand rather than on a timer: this is a local-first personal
tool with no scheduler, and polling a provider in the background is exactly
the behavior the compliance rules restrict.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from app.errors import AppError
from app.models import (
    AwardOffer,
    CreateSearchRequest,
    Watch,
    WatchCreateRequest,
    WatchEvaluation,
    WatchHit,
)
from app.normalize import normalize_search_request
from app.search_service import (
    MAX_FLEXIBLE_DATE_SPAN_DAYS,
    SearchService,
    get_search_service,
)
from app.watch_store import WatchStore, get_watch_store


def _is_synthetic(offer: AwardOffer) -> bool:
    return offer.provider_id == "mock" or bool(offer.source_metadata.get("synthetic"))


class WatchService:
    def __init__(
        self,
        store: WatchStore | None = None,
        search: SearchService | None = None,
    ) -> None:
        self.store = store or get_watch_store()
        self.search = search or get_search_service()

    def create(self, body: WatchCreateRequest) -> Watch:
        if body.end_date < body.start_date:
            raise AppError(
                "VALIDATION_ERROR",
                "end_date must be on or after start_date",
                details={
                    "start_date": body.start_date.isoformat(),
                    "end_date": body.end_date.isoformat(),
                },
            )
        span = (body.end_date - body.start_date).days + 1
        if span > MAX_FLEXIBLE_DATE_SPAN_DAYS:
            raise AppError(
                "VALIDATION_ERROR",
                (
                    f"watch window of {span} days exceeds the "
                    f"{MAX_FLEXIBLE_DATE_SPAN_DAYS}-day maximum"
                ),
                details={"requested_days": span, "max_days": MAX_FLEXIBLE_DATE_SPAN_DAYS},
            )

        # Reuse search normalization so a watch cannot store a route the
        # search pipeline would later reject.
        normalized = normalize_search_request(
            CreateSearchRequest(
                origin=body.origin,
                destination=body.destination,
                departure_date=body.start_date,
                trip_type="one_way",
                passenger_count=body.passenger_count,
                cabin=body.cabin,
                min_award_seats=body.min_award_seats,
                preferred_programs=body.programs,
            )
        )

        watch = Watch(
            watch_id=uuid4(),
            created_at=datetime.now(UTC),
            origin=normalized.origin,
            destination=normalized.destination,
            start_date=body.start_date,
            end_date=body.end_date,
            cabin=normalized.cabin,
            passenger_count=normalized.passenger_count,
            min_award_seats=normalized.min_award_seats,
            max_points=body.max_points,
            programs=normalized.preferred_programs,
            label=body.label,
            real_data_only=body.real_data_only,
        )
        return self.store.add(watch)

    def evaluate(self, watch_id: UUID) -> WatchEvaluation:
        return self._evaluate(self.store.get(watch_id))

    def evaluate_all(self) -> list[WatchEvaluation]:
        return [self._evaluate(w) for w in self.store.all()]

    def _evaluate(self, watch: Watch) -> WatchEvaluation:
        checked_at = datetime.now(UTC)
        hits: list[WatchHit] = []

        span = (watch.end_date - watch.start_date).days + 1
        for offset in range(span):
            day = watch.start_date + timedelta(days=offset)
            normalized = normalize_search_request(
                CreateSearchRequest(
                    origin=watch.origin,
                    destination=watch.destination,
                    departure_date=day,
                    trip_type="one_way",
                    passenger_count=watch.passenger_count,
                    cabin=watch.cabin.value,
                    min_award_seats=watch.min_award_seats,
                    preferred_programs=watch.programs,
                )
            )
            for offer in self.search._offers_for(normalized):
                synthetic = _is_synthetic(offer)
                if watch.real_data_only and synthetic:
                    continue
                if watch.max_points is not None and offer.points > watch.max_points:
                    continue
                hits.append(
                    WatchHit(
                        departure_date=day,
                        points=offer.points,
                        taxes_fees=offer.taxes_fees,
                        program=offer.program,
                        provider_id=offer.provider_id,
                        seats=offer.seats,
                        synthetic=synthetic,
                    )
                )

        hits.sort(key=lambda h: (h.points, h.departure_date))
        triggered = bool(hits)
        best = hits[0].points if hits else None

        if triggered:
            reason = f"{len(hits)} option(s) met the watch conditions; best {best} pts"
        elif watch.max_points is not None:
            reason = f"nothing at or below {watch.max_points} pts in this window"
        else:
            reason = "no availability found in this window"
        if watch.real_data_only:
            reason += " (synthetic inventory excluded)"

        self.store.mark_checked(watch.watch_id, checked_at=checked_at, triggered=triggered)

        return WatchEvaluation(
            watch_id=watch.watch_id,
            label=watch.label,
            triggered=triggered,
            checked_at=checked_at,
            hits=hits[:20],
            best_points=best,
            reason=reason,
        )


def get_watch_service() -> WatchService:
    return WatchService()
