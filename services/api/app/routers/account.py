"""Export and delete user-owned local data (P2-T7)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends

from app.deps import require_api_token
from app.import_store import ImportStore, get_import_store
from app.models import UserDataDeleteResponse, UserDataExport
from app.watch_store import WatchStore, get_watch_store

router = APIRouter(prefix="/v1/account", tags=["account"])


@router.get(
    "/export",
    response_model=UserDataExport,
    summary="Export user-owned imports and watches",
)
def export_account(
    _auth: Annotated[None, Depends(require_api_token)],
    imports: Annotated[ImportStore, Depends(get_import_store)],
    watches: Annotated[WatchStore, Depends(get_watch_store)],
) -> UserDataExport:
    return UserDataExport(
        exported_at=datetime.now(UTC),
        imports=imports.all_raw(),
        watches=watches.all(),
        notes=[
            "Search jobs are ephemeral and are not included.",
            "This file is user-owned and stays on this machine.",
        ],
    )


@router.delete(
    "",
    response_model=UserDataDeleteResponse,
    summary="Delete all user-owned imports and watches",
)
def delete_account(
    _auth: Annotated[None, Depends(require_api_token)],
    imports: Annotated[ImportStore, Depends(get_import_store)],
    watches: Annotated[WatchStore, Depends(get_watch_store)],
) -> UserDataDeleteResponse:
    return UserDataDeleteResponse(
        imports_deleted=imports.clear(),
        watches_deleted=watches.clear(),
        notes=["Search job cache was not touched; it is process-local and ephemeral."],
    )
