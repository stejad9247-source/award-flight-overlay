"""FastAPI entrypoint — local-first award flight overlay API."""

from __future__ import annotations

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.deps import check_postgres, check_redis, require_api_token
from app.models import HealthResponse, ReadyResponse, SearchRequest
from app.providers.manual_import import ManualImportProvider
from app.providers.mock import MockAwardProvider
from app.providers.pointsme_stub import PointsMeConnector

settings = get_settings()

app = FastAPI(
    title="Award Flight Overlay API",
    version="0.1.0",
    description="Local-first cash vs award comparison service (paper/personal use).",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health", response_model=HealthResponse)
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


@app.get("/ready", response_model=ReadyResponse)
def ready() -> ReadyResponse:
    cfg = get_settings()
    deps = [
        check_postgres(cfg.database_url),
        check_redis(cfg.redis_url),
    ]
    ok = all(d.ok for d in deps)
    return ReadyResponse(status="ready" if ok else "not_ready", dependencies=deps)


@app.get("/v1/providers")
def list_providers(_: None = Depends(require_api_token)) -> dict:
    """List provider capability declarations (no live third-party calls)."""
    cfg = get_settings()
    providers = []
    if cfg.providers_mock_enabled:
        providers.append(MockAwardProvider().capabilities.model_dump())
    if cfg.providers_manual_import_enabled:
        providers.append(ManualImportProvider().capabilities.model_dump())
    providers.append(
        PointsMeConnector(enabled=cfg.providers_pointsme_enabled).capabilities.model_dump()
    )
    return {"providers": providers}


@app.post("/v1/search/mock")
def search_mock(
    request: SearchRequest,
    _: None = Depends(require_api_token),
) -> dict:
    """Smoke search against the deterministic MockAwardProvider only."""
    cfg = get_settings()
    if not cfg.providers_mock_enabled:
        return {"offers": [], "provider": "mock", "enabled": False}
    offers = MockAwardProvider().search_awards(request)
    return {
        "offers": [o.model_dump(mode="json") for o in offers],
        "provider": "mock",
        "enabled": True,
        "note": "Estimated mock data only — not confirmed inventory.",
    }
