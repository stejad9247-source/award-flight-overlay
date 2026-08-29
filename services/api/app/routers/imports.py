"""User award import endpoints under /v1/imports (Mode B)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Body, Depends

from app.config import Settings, get_settings
from app.deps import require_api_token
from app.errors import AppError
from app.import_store import ImportStore, get_import_store
from app.models import (
    AwardOffer,
    ManualAwardImport,
    ManualImportRejection,
    ManualImportRequest,
    ManualImportResponse,
    ManualImportSummary,
)
from app.providers.manual_import import manual_import_to_offer

router = APIRouter(prefix="/v1/imports", tags=["imports"])


def _require_enabled(settings: Settings) -> None:
    if not settings.providers_manual_import_enabled:
        raise AppError(
            "PROVIDER_DISABLED",
            "Manual import is disabled",
            status_code=503,
            details={"provider": "manual_import"},
        )


@router.post(
    "",
    response_model=ManualImportResponse,
    summary="Import user-supplied award availability",
    responses={
        400: {"description": "Validation error"},
        401: {"description": "Invalid API token"},
        503: {"description": "Provider disabled"},
    },
)
def create_import(
    payload: Annotated[ManualImportRequest, Body()],
    _auth: Annotated[None, Depends(require_api_token)],
    store: Annotated[ImportStore, Depends(get_import_store)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ManualImportResponse:
    _require_enabled(settings)

    offset = 0 if payload.replace_existing else store.count()
    accepted: list[AwardOffer] = []
    accepted_raw: list[ManualAwardImport] = []
    rejected: list[ManualImportRejection] = []

    # Row-level validation: one bad row must not discard the whole import.
    for i, item in enumerate(payload.offers):
        try:
            accepted.append(manual_import_to_offer(item, index=offset + i))
            accepted_raw.append(item)
        except ValueError as exc:
            rejected.append(ManualImportRejection(index=i, reason=str(exc)))

    if payload.replace_existing:
        total = store.replace(accepted, accepted_raw)
    else:
        total = store.add(accepted, accepted_raw)

    notes = [
        "User-supplied availability is stored locally and never sent to third parties.",
        "Imported rows are labeled ESTIMATED; this project does not verify them.",
        "Import state is in-memory and does not survive an API restart.",
    ]
    if rejected:
        notes.append(f"{len(rejected)} row(s) rejected; see rejected[] for reasons.")

    return ManualImportResponse(
        accepted=len(accepted),
        rejected=rejected,
        total_stored=total,
        notes=notes,
    )


@router.get(
    "",
    response_model=ManualImportSummary,
    summary="Summarize stored imports",
)
def get_imports(
    _auth: Annotated[None, Depends(require_api_token)],
    store: Annotated[ImportStore, Depends(get_import_store)],
) -> ManualImportSummary:
    offers = store.all_offers()
    return ManualImportSummary(
        total_stored=len(offers),
        programs=sorted({o.program for o in offers}),
        routes=sorted({f"{o.segments[0].origin}-{o.segments[-1].destination}" for o in offers}),
    )


@router.get(
    "/export",
    response_model=list[ManualAwardImport],
    summary="Export stored imports as submitted (user-owned data)",
)
def export_imports(
    _auth: Annotated[None, Depends(require_api_token)],
    store: Annotated[ImportStore, Depends(get_import_store)],
) -> list[ManualAwardImport]:
    return store.all_raw()


@router.delete(
    "",
    response_model=ManualImportSummary,
    summary="Delete all stored imports",
)
def delete_imports(
    _auth: Annotated[None, Depends(require_api_token)],
    store: Annotated[ImportStore, Depends(get_import_store)],
) -> ManualImportSummary:
    store.clear()
    return ManualImportSummary(total_stored=0, programs=[], routes=[])
