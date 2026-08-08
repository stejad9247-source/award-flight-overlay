"""Dependency helpers for readiness and auth."""

from __future__ import annotations

import secrets

import psycopg
import redis
from fastapi import Header, HTTPException, status

from app.config import get_settings
from app.models import ReadyDependency


def require_api_token(
    authorization: str | None = Header(default=None),
) -> None:
    """Optional bearer check. Do not accept Settings as a param — FastAPI would
    treat the Pydantic model as a nested request body."""
    cfg = get_settings()
    if cfg.api_token is None:
        return
    expected = f"Bearer {cfg.api_token}"
    if not authorization or not secrets.compare_digest(authorization, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="invalid or missing API token",
        )


def check_postgres(database_url: str) -> ReadyDependency:
    # Accept both postgresql:// and postgresql+psycopg://
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    try:
        with psycopg.connect(dsn, connect_timeout=2) as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                cur.fetchone()
        return ReadyDependency(name="postgres", ok=True, detail="reachable")
    except (psycopg.Error, OSError, ValueError) as exc:
        return ReadyDependency(name="postgres", ok=False, detail=type(exc).__name__)


def check_redis(redis_url: str) -> ReadyDependency:
    try:
        client = redis.Redis.from_url(redis_url, socket_connect_timeout=2)
        pong = client.ping()
        client.close()
        if pong:
            return ReadyDependency(name="redis", ok=True, detail="reachable")
        return ReadyDependency(name="redis", ok=False, detail="ping_failed")
    except (redis.RedisError, OSError, ValueError) as exc:
        return ReadyDependency(name="redis", ok=False, detail=type(exc).__name__)
