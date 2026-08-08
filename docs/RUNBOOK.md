# Runbook — Award Flight Overlay (local)

**Audience:** Operator (personal machine)  
**Phase:** 1 scaffold

## Normal startup

1. Start Docker Desktop.
2. From repo root: `docker compose up -d`
3. Confirm healthy: `docker compose ps` (postgres + redis healthy).
4. Start API:

```powershell
cd services\api
uv run uvicorn app.main:app --host 127.0.0.1 --port 8791
```

5. Optional web shell: `pnpm --filter @afo/web dev`
6. Check `GET http://127.0.0.1:8791/health` → `status: ok`
7. Check `GET http://127.0.0.1:8791/ready` → `status: ready` when Postgres/Redis are up

## Normal shutdown

1. Ctrl+C API and web processes  
2. `docker compose down`  

## Health signals

| Endpoint | Good | Bad |
|----------|------|-----|
| `/health` | `status=ok`, `bind_host=127.0.0.1` | Process down |
| `/ready` | `status=ready`, both deps `ok` | Postgres/Redis unreachable |

## Common failures

| Symptom | Likely cause | Action |
|---------|--------------|--------|
| `/ready` not_ready postgres | Compose not up / port conflict | `docker compose up -d`; check 5432 |
| `/ready` not_ready redis | Compose not up | Check 6379 |
| Settings ValueError on 0.0.0.0 | Bad `.env` | Set `API_HOST=127.0.0.1` |
| 401 on `/v1/*` | `API_TOKEN` set | Send `Authorization: Bearer <token>` |

## Security reminders

- Do not expose the API on LAN without `API_TOKEN`  
- Do not enable `PROVIDERS_POINTSME_ENABLED` without compliance ADR  
- Do not load extension builds that request broad host permissions (Phase 1 requests none)  
- Never put real Amex/points.me/Google credentials in `.env`  

## Incident: unexpected non-loopback bind

1. Stop the API immediately  
2. Inspect `.env` for `API_HOST`  
3. Reset to `127.0.0.1`  
4. Confirm `/health` shows `bind_host=127.0.0.1`  

## Data locations

| Data | Location |
|------|----------|
| Postgres volume | Docker volume `afo_pg_data` |
| Redis volume | Docker volume `afo_redis_data` |
| Extension build | `apps/extension/dist` (gitignored) |

Phase 1 does not yet persist award business data beyond infrastructure smoke checks.
