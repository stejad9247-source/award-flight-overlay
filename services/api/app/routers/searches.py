"""Resource-oriented search endpoints under /v1/searches."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Header

from app.deps import require_api_token
from app.models import (
    CreateSearchRequest,
    FlexibleDateSearchRequest,
    FlexibleDateSearchResponse,
    SearchResponse,
    SearchResultsResponse,
)
from app.search_service import SearchService, get_search_service

router = APIRouter(prefix="/v1/searches", tags=["searches"])


@router.post(
    "/flexible-dates",
    response_model=FlexibleDateSearchResponse,
    summary="Cheapest award points per day across a departure date range",
    responses={
        400: {"description": "Invalid or oversized date range"},
        401: {"description": "Invalid API token"},
        503: {"description": "Provider disabled"},
    },
)
def flexible_date_search(
    payload: Annotated[FlexibleDateSearchRequest, Body()],
    _auth: Annotated[None, Depends(require_api_token)],
    service: Annotated[SearchService, Depends(get_search_service)],
) -> FlexibleDateSearchResponse:
    return service.flexible_date_search(payload)


@router.post(
    "",
    response_model=SearchResponse,
    summary="Create a search (sync mock orchestration)",
    responses={
        400: {"description": "Validation / normalization error"},
        401: {"description": "Invalid API token"},
        503: {"description": "Provider disabled"},
    },
)
def create_search(
    payload: Annotated[CreateSearchRequest, Body()],
    _auth: Annotated[None, Depends(require_api_token)],
    service: Annotated[SearchService, Depends(get_search_service)],
    idempotency_key: Annotated[
        str | None,
        Header(
            alias="Idempotency-Key",
            description=(
                "Optional client key for safe retries. P2-T1 keeps keys in process memory only; "
                "full persistence semantics arrive with durable search jobs."
            ),
        ),
    ] = None,
) -> SearchResponse:
    rec = service.create_search(payload, idempotency_key=idempotency_key)
    return rec.to_response()


@router.get(
    "/{search_id}",
    response_model=SearchResponse,
    summary="Get search metadata/status",
    responses={404: {"description": "Search not found"}},
)
def get_search(
    search_id: UUID,
    _auth: Annotated[None, Depends(require_api_token)],
    service: Annotated[SearchService, Depends(get_search_service)],
) -> SearchResponse:
    return service.get_search(search_id).to_response()


@router.get(
    "/{search_id}/results",
    response_model=SearchResultsResponse,
    summary="Get normalized search results",
    responses={404: {"description": "Search not found"}},
)
def get_search_results(
    search_id: UUID,
    _auth: Annotated[None, Depends(require_api_token)],
    service: Annotated[SearchService, Depends(get_search_service)],
) -> SearchResultsResponse:
    return service.get_results(search_id)
