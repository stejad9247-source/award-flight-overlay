# Award Flight Overlay

Local-first Chrome Extension + companion web/API that compares **cash fares** with **award (points/miles) options** for Google Flights itineraries.

**Personal use. No bookings, transfers, payments, or third-party login automation.**

## Phase status

- Phase 0 docs: complete  
- Phase 1 scaffold: in progress / see `docs/LOOP_STATE.md`

## Quick start (Windows PowerShell)

```powershell
cd D:\AI Apps\Projects\award-flight-overlay
pnpm install
Copy-Item .env.example .env
docker compose up -d
cd services\api
uv sync --group dev
uv run uvicorn app.main:app --host 127.0.0.1 --port 8791
```

In another terminal:

```powershell
pnpm --filter @afo/web dev
```

- API health: http://127.0.0.1:8791/health  
- API ready: http://127.0.0.1:8791/ready  
- Web shell: http://127.0.0.1:3000  

Full commands: [docs/local-development.md](docs/local-development.md) · Ops notes: [docs/RUNBOOK.md](docs/RUNBOOK.md)

## Safety defaults

- API binds to `127.0.0.1` only by default  
- `API_TOKEN` optional on loopback; required off-loopback  
- Providers: Mock + Manual Import only; points.me stub disabled  
- Extension Phase 1 shell has **no** Google Flights host permissions  

## License

Private repository. All rights reserved.
