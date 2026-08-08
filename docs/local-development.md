# Local Development

## Prerequisites

| Tool | Version |
|------|---------|
| Node.js | >= 20 |
| pnpm | 9.15.x (`npm install -g pnpm@9.15.0`) |
| Python | 3.12+ (via `uv` recommended) |
| uv | latest (`powershell -c "irm https://astral.sh/uv/install.ps1 \| iex"`) |
| Docker Desktop | with Compose v2 |

## Setup (PowerShell)

```powershell
cd "D:\AI Apps\Projects\award-flight-overlay"
pnpm install
Copy-Item .env.example .env
docker compose up -d
cd services\api
uv sync --group dev
```

## Setup (WSL / bash)

```bash
cd /mnt/d/AI\ Apps/Projects/award-flight-overlay
pnpm install
cp .env.example .env
docker compose up -d
cd services/api
uv sync --group dev
```

## Run API

```powershell
cd services\api
uv run uvicorn app.main:app --host 127.0.0.1 --port 8791
```

Verify:

```powershell
Invoke-RestMethod http://127.0.0.1:8791/health
Invoke-RestMethod http://127.0.0.1:8791/ready
```

## Run web shell

```powershell
pnpm --filter @afo/web dev
```

Open http://127.0.0.1:3000

## Build extension shell

```powershell
pnpm --filter @afo/extension build
```

Load `apps/extension/dist` as an unpacked extension in Chrome (`chrome://extensions` → Developer mode). Phase 1 has no content scripts and no Google Flights host permissions.

## Test / lint / build

```powershell
# JS monorepo
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build

# Python API
cd services\api
uv run ruff check .
uv run pytest -q
```

## Shutdown

```powershell
# Stop API / Next with Ctrl+C
docker compose down
```

To also remove DB volumes:

```powershell
docker compose down -v
```

## Notes

- Never commit `.env`  
- Do not set `API_HOST=0.0.0.0`  
- points.me flag must remain `false` until an authorized integration path exists  
