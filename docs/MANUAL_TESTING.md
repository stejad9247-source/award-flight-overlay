# Manual testing — Google Flights overlay (P3-T1)

Human verification on live Google Flights. Automated CI uses fixtures only.

## Prerequisites

1. Node 20+, pnpm, uv, Docker Compose (API deps) as in `docs/local-development.md`.
2. From repo root:

```powershell
docker compose up -d
pnpm install
pnpm --filter @afo/extension build
pnpm api:dev
```

Leave the API running on `http://127.0.0.1:8791`. Confirm `GET http://127.0.0.1:8791/health` returns ok.

## Load the unpacked extension

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. **Load unpacked** → select `apps/extension/dist`
4. Confirm the extension card shows version `0.3.0` and permissions limited to Google Flights + localhost:8791
5. Optional: open `privacy.html` via the extension package path to read the privacy blurb

## Live Google Flights checks

1. Open `https://www.google.com/travel/flights` (logged out is fine)
2. Search a **one-way** domestic route (e.g. JFK → LAX) for a future date
3. Wait for the results list to settle

### Collapsed rows (reduced fields)

- Expect a compact badge like `~45k pts via AAdvantage · est.` on some cards (mock inventory)
- Badge must include **est.** and must **not** use confirmed/MATCHED styling
- Clicking a badge opens the **side panel** with POSSIBLE_MATCH explanations and estimated CPP

### Expanded row upgrade

1. Click a result row to expand native Google Flights details (do this yourself — the extension must not auto-expand)
2. After expansion settles, the badge for that card may upgrade to a non-`est.` MATCHED style **only if** a flight number was parsed and the matcher returns MATCHED
3. Side panel should show flight-number-based explanation when MATCHED

### Fail-closed

- If you stop the API (`Ctrl+C` on `pnpm api:dev`), badges should disappear and a single bottom-right **API offline** chip may appear — no per-card error spam
- Round-trip searches badge **outbound** cards only. The side panel must hide CPP and explain that the cash price is a round-trip total. Check logs for `round_trip_outbound_only` (not `round_trip_skipped`)

## What not to expect

- No auto-click / auto-expand / scrolling by the extension
- No cash comparison on the compact badge
- No live Amex or points.me calls (static transfer table only in the side panel)
- No other host sites

## After testing

Unload the extension or disable it. Stop the API and Compose stack when finished.
