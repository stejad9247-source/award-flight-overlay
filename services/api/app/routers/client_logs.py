"""Sanitized client diagnostic intake (extension → local API only)."""

from __future__ import annotations

import logging
from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.deps import require_api_token

logger = logging.getLogger("afo.client_logs")

router = APIRouter(prefix="/v1/client-logs", tags=["diagnostics"])


class ClientLogRequest(BaseModel):
    event: str = Field(min_length=1, max_length=120)
    details: dict[str, Any] = Field(default_factory=dict)
    source: str = Field(default="extension", max_length=64)
    url: str | None = Field(default=None, max_length=500)


class ClientLogResponse(BaseModel):
    ok: bool = True


@router.post("", response_model=ClientLogResponse)
def ingest_client_log(
    body: ClientLogRequest,
    _: None = Depends(require_api_token),
) -> ClientLogResponse:
    """Accept sanitized diagnostics. Never store raw HTML or secrets."""
    safe_details = {
        k: v
        for k, v in body.details.items()
        if k.lower() not in {"html", "cookie", "authorization", "token", "password"}
    }
    logger.info(
        "client_log event=%s source=%s url=%s details=%s",
        body.event,
        body.source,
        body.url,
        safe_details,
    )
    return ClientLogResponse(ok=True)
