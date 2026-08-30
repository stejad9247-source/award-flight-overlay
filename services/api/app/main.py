"""FastAPI entrypoint — local-first award flight overlay API."""

from __future__ import annotations

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from pydantic import BaseModel

from app.config import get_settings
from app.deps import check_postgres, check_redis, require_api_token
from app.errors import AppError, app_error_handler
from app.models import (
    ErrorResponse,
    HealthResponse,
    ProviderCapabilities,
    ReadyResponse,
)
from app.providers.manual_import import ManualImportProvider
from app.providers.mock import MockAwardProvider
from app.providers.pointsme_stub import PointsMeConnector
from app.routers import account, client_logs, imports, matches, searches, watches

settings = get_settings()


class ProvidersResponse(BaseModel):
    providers: list[ProviderCapabilities]


app = FastAPI(
    title="Award Flight Overlay API",
    version="0.3.0",
    description=(
        "Local-first cash vs award comparison service (personal use). "
        "Search jobs under /v1/searches are ephemeral in-memory. "
        "POST /v1/matches compares a provided host itinerary to award offers."
    ),
    responses={
        400: {"model": ErrorResponse, "description": "Structured application error"},
        404: {"model": ErrorResponse, "description": "Not found"},
        503: {"model": ErrorResponse, "description": "Dependency/provider unavailable"},
    },
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o for o in settings.cors_origin_list if not o.endswith("://*")],
    allow_origin_regex=r"chrome-extension://.*",
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
)

app.add_exception_handler(AppError, app_error_handler)
app.include_router(searches.router)
app.include_router(matches.router)
app.include_router(imports.router)
app.include_router(watches.router)
app.include_router(account.router)
app.include_router(client_logs.router)


def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    schema = get_openapi(
        title=app.title,
        version=app.version,
        description=app.description,
        routes=app.routes,
    )
    schema.setdefault("components", {}).setdefault("parameters", {})["IdempotencyKey"] = {
        "name": "Idempotency-Key",
        "in": "header",
        "required": False,
        "schema": {"type": "string"},
        "description": (
            "Optional idempotency key for POST /v1/searches. Stored in-memory only for P2-T1."
        ),
    }
    app.openapi_schema = schema
    return app.openapi_schema


app.openapi = custom_openapi  # type: ignore[method-assign]


@app.get("/health", response_model=HealthResponse, tags=["system"])
def health() -> HealthResponse:
    cfg = get_settings()
    return HealthResponse(
        status="ok",
        service="afo-api",
        env=cfg.app_env,
        bind_host=cfg.api_host,
        auth_required=cfg.api_token is not None,
        providers={
            "mock": cfg.providers_mock_enabled,
            "manual_import": cfg.providers_manual_import_enabled,
            "pointsme": cfg.providers_pointsme_enabled,
            "official_api": cfg.providers_official_api_enabled,
        },
    )


@app.get("/ready", response_model=ReadyResponse, tags=["system"])
def ready() -> ReadyResponse:
    cfg = get_settings()
    deps = [
        check_postgres(cfg.database_url),
        check_redis(cfg.redis_url),
    ]
    ok = all(d.ok for d in deps)
    return ReadyResponse(status="ready" if ok else "not_ready", dependencies=deps)


@app.get("/v1/providers", response_model=ProvidersResponse, tags=["providers"])
def list_providers(_: None = Depends(require_api_token)) -> ProvidersResponse:
    """List provider capability declarations (no live third-party calls)."""
    cfg = get_settings()
    providers: list[ProviderCapabilities] = []
    if cfg.providers_mock_enabled:
        providers.append(MockAwardProvider().capabilities)
    if cfg.providers_manual_import_enabled:
        providers.append(ManualImportProvider().capabilities)
    providers.append(PointsMeConnector(enabled=cfg.providers_pointsme_enabled).capabilities)
    return ProvidersResponse(providers=providers)
