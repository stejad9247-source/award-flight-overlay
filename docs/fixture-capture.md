# Fixture Capture Checklist (Human Only)

Manual capture of browser HTML for parser/matcher risk spikes.  
**Never** automate Google Flights or amex.point.me capture (no Playwright/Puppeteer/scripts against live sites). Automation is allowed later only to **replay** saved fixtures in tests.

## Hard rules

1. Capture only while you are already logged in (if the page requires auth). Do not share credentials with agents or CI.
2. Before saving HTML, scrub or avoid personal data (name, email, account numbers, cookies, tokens).
3. Prefer “Save As → Webpage, Complete” or DevTools → Elements → copy outer HTML of the main results container when full-page save is huge.
4. Pair every `.html` with a `.meta.json` sidecar using the schema below.
5. Run `pnpm fixtures:validate` before committing.
6. Optional: put personal strings in repo-root `.fixture-blocklist` (gitignored) so the redaction scan fails if they leak into fixtures.

## Directory layout

```
apps/extension/tests/fixtures/
  google-flights/           # HTML + .meta.json
    screenshots/            # optional PNG/WebP (not required for validate)
  amex-pointme/
    screenshots/
  fixture-meta.schema.json
```

Synthetic validator samples live under `apps/extension/tests/samples/` and are **not** scanned by the default `fixtures:validate` run.

## Naming convention

```
{source-prefix}_{descriptor}_{state}_{YYYYMMDD}.html
{source-prefix}_{descriptor}_{state}_{YYYYMMDD}.meta.json
```

| Source | Prefix |
|--------|--------|
| google-flights | `gf` |
| amex-pointme | `apm` |

Examples:

- `gf_jfk_lax_oneway_results_20260809.html`
- `apm_transfer_table_logged_in_20260809.html`

Naming mismatches are **warnings** (documented exceptions allowed). Missing/invalid sidecars are **errors**.

## Capture procedure (Google Flights)

1. Open Google Flights in a normal browser profile (human).
2. Run a representative search (document params in meta).
3. Wait until results settle (or capture an empty/error state intentionally).
4. Save HTML into `apps/extension/tests/fixtures/google-flights/`.
5. Optionally screenshot into `.../google-flights/screenshots/`.
6. Write the `.meta.json` sidecar (see schema).
7. Fill selector notes in `apps/extension/tests/fixtures/google-flights/README.md` (reconnaissance stub).
8. Run `pnpm fixtures:validate`.

## Capture procedure (amex.point.me)

1. Log in yourself in a private browser session (never commit cookies).
2. Navigate to the award / transfer view you want to fixture.
3. Save HTML into `apps/extension/tests/fixtures/amex-pointme/`.
4. Redact account identifiers from the HTML if present.
5. Write `.meta.json` with `logged_in: true` only if the saved DOM reflects an authenticated view **without** embedding secrets.
6. Run `pnpm fixtures:validate` — redaction failures are hard errors for this directory.

## Metadata sidecar schema

Canonical schema file: `apps/extension/tests/fixtures/fixture-meta.schema.json`.

Required fields:

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | Stable id; usually the filename stem |
| `source` | enum | `google-flights` \| `amex-pointme` |
| `captured_at` | string (ISO-8601 datetime) | When you captured |
| `capture_method` | enum | `manual_save_as` \| `manual_devtools` \| `manual_other` |
| `logged_in` | boolean | Whether the page reflected a logged-in session |
| `url` | string | URL at capture time (strip tokens/query secrets) |
| `search_params` | object | Origin/destination/dates/cabin/etc. (may be `{}`) |
| `state` | enum | `results` \| `empty` \| `error` \| `loading` \| `partial` \| `logged_out` \| `other` |
| `notes` | string | Human notes / redaction steps taken |
| `expected_extractions` | object | What a future parser should extract (freeform keys) |

Example `.meta.json`:

```json
{
  "id": "gf_jfk_lax_oneway_results_20260809",
  "source": "google-flights",
  "captured_at": "2026-08-09T16:00:00Z",
  "capture_method": "manual_save_as",
  "logged_in": false,
  "url": "https://www.google.com/travel/flights",
  "search_params": {
    "origin": "JFK",
    "destination": "LAX",
    "departure_date": "2026-09-01",
    "cabin": "economy",
    "passengers": 1
  },
  "state": "results",
  "notes": "Synthetic example only — replace with real human capture.",
  "expected_extractions": {
    "origin": "JFK",
    "destination": "LAX",
    "departure_local_date": "2026-09-01"
  }
}
```

## Redaction scan

The validator fails on matches for:

- email addresses
- case-insensitive tokens: `token`, `session`, `authorization`, `cookie`
- any line from repo-root `.fixture-blocklist` (one string per line; `#` comments allowed)

For `amex-pointme/`: hard **fail**.  
For `google-flights/`: **warn** (still fail if blocklist hits, to protect personal strings).

## Size

If the fixture tree exceeds **50MB**, the validator warns. Uncomment the Git LFS rule in `.gitattributes` if needed — LFS is not enabled by default.
