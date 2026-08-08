"""Core domain / contract models for Phase 1 foundation."""

from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import Any, Literal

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
    UNKNOWN = "unknown"


class Segment(BaseModel):
    origin: str = Field(min_length=3, max_length=3)
    destination: str = Field(min_length=3, max_length=3)
    dep_local: datetime
    arr_local: datetime
    marketing_carrier: str | None = None
    operating_carrier: str | None = None
    flight_number: str | None = None


class NormalizedItinerary(BaseModel):
    segments: list[Segment] = Field(min_length=1)
    cabin: Cabin = Cabin.UNKNOWN
    stops: int = Field(ge=0)
    duration_minutes: int | None = Field(default=None, ge=0)
    passenger_count: int | None = Field(default=None, ge=1)
    host_id: str = "google_flights"


class CashOffer(BaseModel):
    amount: float = Field(ge=0)
    currency: str = Field(min_length=3, max_length=3)
    itinerary: NormalizedItinerary
    observed_at: datetime


class ProviderCapabilities(BaseModel):
    """Capability declaration for award-data providers."""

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
    observed_at: datetime
    ingest_method: Literal["mock", "manual_import", "api", "stub"]
    raw_ref: str | None = None


class AwardOffer(BaseModel):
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


class SearchRequest(BaseModel):
    itinerary: NormalizedItinerary
    cash: CashOffer | None = None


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
