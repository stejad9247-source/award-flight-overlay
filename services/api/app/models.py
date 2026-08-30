"""Domain models and API contracts (OpenAPI source via FastAPI)."""

from __future__ import annotations

from datetime import date, datetime, time
from enum import StrEnum
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, Field


class VerificationStatus(StrEnum):
    CONFIRMED = "CONFIRMED"
    CACHED = "CACHED"
    ESTIMATED = "ESTIMATED"
    STALE = "STALE"
    NOT_FOUND = "NOT_FOUND"


class MatchVerdict(StrEnum):
    MATCHED = "MATCHED"
    POSSIBLE_MATCH = "POSSIBLE_MATCH"
    NO_MATCH = "NO_MATCH"


class Cabin(StrEnum):
    ECONOMY = "economy"
    PREMIUM_ECONOMY = "premium_economy"
    BUSINESS = "business"
    FIRST = "first"


class TripType(StrEnum):
    ONE_WAY = "one_way"
    ROUND_TRIP = "round_trip"


class SearchStatus(StrEnum):
    """Ephemeral in-memory search job status (P2-T1; not persisted)."""

    COMPLETED = "COMPLETED"
    NO_RESULTS = "NO_RESULTS"
    FAILED = "FAILED"


class Segment(BaseModel):
    origin: str = Field(min_length=3, max_length=3, description="IATA airport code")
    destination: str = Field(min_length=3, max_length=3)
    dep_local: datetime = Field(description="Local departure datetime (airport local)")
    arr_local: datetime = Field(description="Local arrival datetime (airport local)")
    dep_utc: datetime | None = Field(default=None, description="UTC departure when known")
    arr_utc: datetime | None = Field(default=None, description="UTC arrival when known")
    marketing_carrier: str | None = None
    operating_carrier: str | None = None
    flight_number: str | None = None


class NormalizedItinerary(BaseModel):
    segments: list[Segment] = Field(min_length=1)
    cabin: Cabin
    stops: int = Field(ge=0)
    duration_minutes: int | None = Field(default=None, ge=0)
    passenger_count: int = Field(ge=1)
    host_id: str = "mock"


class CashOffer(BaseModel):
    """Placeholder for future cash comparison (not populated in P2-T1)."""

    amount: float = Field(ge=0)
    currency: str = Field(min_length=3, max_length=3)
    itinerary: NormalizedItinerary | None = None
    observed_at: datetime | None = None


class ProviderCapabilities(BaseModel):
    provider_id: str
    display_name: str
    supported_search_fields: list[str]
    freshness_ttl_seconds: int = Field(ge=0)
    verification_quality: Literal["confirmed", "estimated", "cached", "manual"]
    deep_link_support: bool
    rate_limit_per_minute: int | None = Field(default=None, ge=0)
    requires_user_consent: bool = False
    live_enabled: bool = False


class DataProvenance(BaseModel):
    provider_id: str
    provider_display_name: str
    observed_at: datetime
    ingest_method: Literal["mock", "manual_import", "api", "stub"]
    raw_ref: str | None = None


class DepartureTimeWindow(BaseModel):
    """Optional local-time preference window on the departure date."""

    earliest_local: time | None = None
    latest_local: time | None = None


class CreateSearchRequest(BaseModel):
    """Inbound search create body (pre-normalization)."""

    origin: str = Field(description="Origin airport or metro code (e.g. JFK, NYC)")
    destination: str = Field(description="Destination airport or metro code")
    departure_date: date
    return_date: date | None = None
    trip_type: TripType
    passenger_count: int = Field(default=1, ge=1, le=9)
    cabin: str = Field(default="economy", description="Cabin label or alias")
    min_award_seats: int = Field(default=1, ge=1, le=9)
    departure_time_window: DepartureTimeWindow | None = None
    transferable_currencies: list[str] = Field(default_factory=list)
    preferred_programs: list[str] = Field(default_factory=list)


class NormalizedSearchRequest(BaseModel):
    origin: str
    destination: str
    departure_date: date
    return_date: date | None = None
    trip_type: TripType
    passenger_count: int
    cabin: Cabin
    min_award_seats: int
    departure_time_window: DepartureTimeWindow | None = None
    transferable_currencies: list[str] = Field(default_factory=list)
    preferred_programs: list[str] = Field(default_factory=list)


class MatchResult(BaseModel):
    verdict: MatchVerdict
    confidence: float = Field(ge=0.0, le=1.0)
    explanation: str = Field(description="Human-readable join of evaluated signals")
    signals: list[str] = Field(
        default_factory=list,
        description="Ordered list of every signal evaluated and its outcome",
    )


class MatchCompareRequest(BaseModel):
    """Compare a host NormalizedItinerary to award offers (no DOM parsing)."""

    host_itinerary: NormalizedItinerary
    offers: list[AwardOffer] = Field(min_length=1)
    cabin_flexible: bool = Field(
        default=False,
        description="When true, cabin mismatch is soft; otherwise hard NO_MATCH",
    )


class OfferMatchComparison(BaseModel):
    offer_id: str
    match: MatchResult


class MatchCompareResponse(BaseModel):
    results: list[OfferMatchComparison]
    notes: list[str] = Field(default_factory=list)


class AwardOffer(BaseModel):
    offer_id: str
    provider_id: str
    provider_display_name: str
    program: str
    points: int = Field(ge=0)
    taxes_fees: float = Field(ge=0)
    tax_currency: str = Field(min_length=3, max_length=3)
    cabin: Cabin
    segments: list[Segment] = Field(min_length=1)
    seats: int | None = Field(default=None, ge=0)
    booking_link: str | None = None
    observed_at: datetime
    freshness_ttl_seconds: int = Field(ge=0)
    verification_status: VerificationStatus
    confidence: float = Field(ge=0.0, le=1.0)
    transfer_compatibility: dict[str, Any] | None = None
    source_metadata: dict[str, Any] = Field(default_factory=dict)
    provenance: DataProvenance
    match: MatchResult


class SearchResponse(BaseModel):
    """Metadata for an ephemeral search job."""

    search_id: UUID
    status: SearchStatus
    created_at: datetime
    completed_at: datetime | None = None
    request: NormalizedSearchRequest
    provider_ids: list[str]
    result_count: int = 0
    error_code: str | None = None
    error_message: str | None = None
    notes: list[str] = Field(default_factory=list)


class FlexibleDateSearchRequest(BaseModel):
    """Cheapest-award-by-date over a departure date range."""

    origin: str
    destination: str
    start_date: date
    end_date: date
    trip_type: TripType = TripType.ONE_WAY
    passenger_count: int = Field(default=1, ge=1, le=9)
    cabin: str = Field(default="economy")
    min_award_seats: int = Field(default=1, ge=1, le=9)
    preferred_programs: list[str] = Field(default_factory=list)


class FlexibleDateCell(BaseModel):
    """One day in the range. `cheapest_points` is None when nothing was found."""

    departure_date: date
    cheapest_points: int | None = None
    taxes_fees: float | None = None
    tax_currency: str | None = None
    program: str | None = None
    provider_id: str | None = None
    seats: int | None = None
    offer_count: int = Field(default=0, ge=0)


class FlexibleDateSearchResponse(BaseModel):
    origin: str
    destination: str
    cabin: Cabin
    start_date: date
    end_date: date
    days: list[FlexibleDateCell] = Field(default_factory=list)
    best_date: date | None = Field(
        default=None, description="Date with the lowest points in the range"
    )
    best_points: int | None = None
    notes: list[str] = Field(default_factory=list)


class WatchCreateRequest(BaseModel):
    """Save a route/date window and the conditions worth being told about."""

    origin: str
    destination: str
    start_date: date
    end_date: date
    cabin: str = Field(default="economy")
    passenger_count: int = Field(default=1, ge=1, le=9)
    min_award_seats: int = Field(default=1, ge=1, le=9)
    max_points: int | None = Field(
        default=None, ge=0, description="Alert only at or below this points price"
    )
    programs: list[str] = Field(default_factory=list)
    label: str | None = None
    real_data_only: bool = Field(
        default=False,
        description="Ignore synthetic mock inventory when deciding whether to alert",
    )


class Watch(BaseModel):
    watch_id: UUID
    created_at: datetime
    origin: str
    destination: str
    start_date: date
    end_date: date
    cabin: Cabin
    passenger_count: int
    min_award_seats: int
    max_points: int | None = None
    programs: list[str] = Field(default_factory=list)
    label: str | None = None
    real_data_only: bool = False
    last_checked_at: datetime | None = None
    last_triggered_at: datetime | None = None


class WatchHit(BaseModel):
    departure_date: date
    points: int
    taxes_fees: float
    program: str
    provider_id: str
    seats: int | None = None
    synthetic: bool = False


class WatchEvaluation(BaseModel):
    watch_id: UUID
    label: str | None = None
    triggered: bool
    checked_at: datetime
    hits: list[WatchHit] = Field(default_factory=list)
    best_points: int | None = None
    reason: str


class WatchListResponse(BaseModel):
    watches: list[Watch] = Field(default_factory=list)


class WatchEvaluationListResponse(BaseModel):
    evaluations: list[WatchEvaluation] = Field(default_factory=list)
    triggered_count: int = Field(default=0, ge=0)
    notes: list[str] = Field(default_factory=list)


class ManualAwardImport(BaseModel):
    """
    One user-supplied award availability row (Mode B).

    Deliberately flatter than AwardOffer: the user types or exports these, so
    the API accepts a minimal shape and derives the rest.
    """

    origin: str = Field(min_length=3, max_length=3)
    destination: str = Field(min_length=3, max_length=3)
    departure_date: date
    program: str = Field(min_length=1, description="e.g. aa_aadvantage")
    points: int = Field(ge=0)
    taxes_fees: float = Field(default=0.0, ge=0)
    tax_currency: str = Field(default="USD", min_length=3, max_length=3)
    cabin: Cabin = Cabin.ECONOMY
    seats: int = Field(default=1, ge=0)
    dep_local: datetime | None = Field(
        default=None, description="Local departure datetime; defaults to 00:00 on departure_date"
    )
    arr_local: datetime | None = None
    marketing_carrier: str | None = None
    operating_carrier: str | None = None
    flight_number: str | None = None
    booking_link: str | None = None
    source_note: str | None = Field(
        default=None, description="Where the user got this row (free text, kept in provenance)"
    )


class ManualImportRequest(BaseModel):
    offers: list[ManualAwardImport] = Field(min_length=1)
    replace_existing: bool = Field(
        default=False,
        description="Clear previously imported rows before adding these",
    )


class ManualImportRejection(BaseModel):
    index: int = Field(ge=0, description="Position in the submitted list")
    reason: str


class ManualImportResponse(BaseModel):
    accepted: int = Field(ge=0)
    rejected: list[ManualImportRejection] = Field(default_factory=list)
    total_stored: int = Field(ge=0)
    notes: list[str] = Field(default_factory=list)


class ManualImportSummary(BaseModel):
    total_stored: int = Field(ge=0)
    programs: list[str] = Field(default_factory=list)
    routes: list[str] = Field(default_factory=list)


class UserDataExport(BaseModel):
    """User-owned local data (imports + watches). Search jobs are not included."""

    exported_at: datetime
    imports: list[ManualAwardImport] = Field(default_factory=list)
    watches: list[Watch] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class UserDataDeleteResponse(BaseModel):
    imports_deleted: int = Field(ge=0)
    watches_deleted: int = Field(ge=0)
    notes: list[str] = Field(default_factory=list)


class SearchResultsResponse(BaseModel):
    search_id: UUID
    status: SearchStatus
    offers: list[AwardOffer]
    cash_offers: list[CashOffer] = Field(default_factory=list)
    notes: list[str] = Field(default_factory=list)


class ErrorBody(BaseModel):
    code: str
    message: str
    details: dict[str, Any] = Field(default_factory=dict)


class ErrorResponse(BaseModel):
    error: ErrorBody


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    env: str
    paper_only_mode: Literal["local_first"] = "local_first"
    bind_host: str
    auth_required: bool
    providers: dict[str, bool]


class ReadyDependency(BaseModel):
    name: str
    ok: bool
    detail: str


class ReadyResponse(BaseModel):
    status: Literal["ready", "not_ready"]
    dependencies: list[ReadyDependency]


# Backward-compatible alias used by older Phase 1 smoke helpers in tests.
class SearchRequest(BaseModel):
    """Deprecated internal shape; prefer NormalizedSearchRequest."""

    itinerary: NormalizedItinerary
    cash: CashOffer | None = None
