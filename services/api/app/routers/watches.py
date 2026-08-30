"""On-demand watchlist endpoints under /v1/watches (P6-T1)."""

from __future__ import annotations

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends

from app.deps import require_api_token
from app.models import (
    Watch,
    WatchCreateRequest,
    WatchEvaluation,
    WatchEvaluationListResponse,
    WatchListResponse,
)
from app.watch_service import WatchService, get_watch_service
from app.watch_store import WatchStore, get_watch_store

router = APIRouter(prefix="/v1/watches", tags=["watches"])


@router.post(
    "",
    response_model=Watch,
    summary="Save a route/date window to check later",
    responses={
        400: {"description": "Validation error"},
        401: {"description": "Invalid API token"},
    },
)
def create_watch(
    payload: Annotated[WatchCreateRequest, Body()],
    _auth: Annotated[None, Depends(require_api_token)],
    service: Annotated[WatchService, Depends(get_watch_service)],
) -> Watch:
    return service.create(payload)


@router.get(
    "",
    response_model=WatchListResponse,
    summary="List saved watches",
)
def list_watches(
    _auth: Annotated[None, Depends(require_api_token)],
    store: Annotated[WatchStore, Depends(get_watch_store)],
) -> WatchListResponse:
    return WatchListResponse(watches=store.all())


@router.get(
    "/export",
    response_model=list[Watch],
    summary="Export saved watches (user-owned data)",
)
def export_watches(
    _auth: Annotated[None, Depends(require_api_token)],
    store: Annotated[WatchStore, Depends(get_watch_store)],
) -> list[Watch]:
    return store.all()


@router.get(
    "/{watch_id}",
    response_model=Watch,
    summary="Get one saved watch",
)
def get_watch(
    watch_id: UUID,
    _auth: Annotated[None, Depends(require_api_token)],
    store: Annotated[WatchStore, Depends(get_watch_store)],
) -> Watch:
    return store.get(watch_id)


@router.post(
    "/check",
    response_model=WatchEvaluationListResponse,
    summary="Check every saved watch now (on-demand; no background polling)",
)
def check_all(
    _auth: Annotated[None, Depends(require_api_token)],
    service: Annotated[WatchService, Depends(get_watch_service)],
) -> WatchEvaluationListResponse:
    evaluations = service.evaluate_all()
    return WatchEvaluationListResponse(
        evaluations=evaluations,
        triggered_count=sum(1 for e in evaluations if e.triggered),
        notes=[
            "Checks run only when you ask; this API does not poll providers in the background.",
            "Mock inventory is synthetic. Use real_data_only to ignore it.",
        ],
    )


@router.post(
    "/{watch_id}/check",
    response_model=WatchEvaluation,
    summary="Check one saved watch now",
)
def check_one(
    watch_id: UUID,
    _auth: Annotated[None, Depends(require_api_token)],
    service: Annotated[WatchService, Depends(get_watch_service)],
) -> WatchEvaluation:
    return service.evaluate(watch_id)


@router.delete(
    "/{watch_id}",
    response_model=WatchListResponse,
    summary="Delete one saved watch",
)
def delete_watch(
    watch_id: UUID,
    _auth: Annotated[None, Depends(require_api_token)],
    store: Annotated[WatchStore, Depends(get_watch_store)],
) -> WatchListResponse:
    store.delete(watch_id)
    return WatchListResponse(watches=store.all())
