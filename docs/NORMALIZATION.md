# Search Request Normalization (P2-T1)

Source of truth for assumptions: `services/api/app/normalize.py`.

## Rules

| Field | Normalization |
|-------|----------------|
| origin / destination | Trim, uppercase; must match `^[A-Z]{3}$` (IATA airport or metro). Metro codes are opaque (no expansion yet). |
| departure_date / return_date | ISO calendar dates (`YYYY-MM-DD`). Not shifted by timezone. |
| trip_type | `one_way` forbids `return_date`. `round_trip` requires `return_date >= departure_date`. |
| cabin | Alias map: economy/coach/y; premium_economy/w/premium; business/j; first/f. |
| passenger_count | Integer 1..9. |
| min_award_seats | Integer 1..9 (may exceed passenger_count). |
| transferable_currencies / preferred_programs | Lower-snake identifiers (`Amex MR` → `amex_mr`). |
| departure_time_window | Optional local times; earliest <= latest. |

## Mock segment timestamps

Mock provider emits airport-local datetimes and derives `dep_utc`/`arr_utc` via the offline airport timezone table (`airportsdata` + `app/airports_tz.py`). Matcher comparisons prefer `dep_utc` + origin IANA TZ over assuming UTC≈local.

## Errors

Structured body:

```json
{ "error": { "code": "INVALID_AIRPORT_CODE", "message": "...", "details": {} } }
```

Stable codes include: `INVALID_AIRPORT_CODE`, `INVALID_ROUTE`, `INVALID_TRIP_COMBINATION`, `INVALID_DATE_RANGE`, `UNSUPPORTED_CABIN`, `INVALID_PASSENGER_COUNT`, `INVALID_MIN_AWARD_SEATS`, `INVALID_TIME_WINDOW`, `SEARCH_NOT_FOUND`, `PROVIDER_DISABLED`.
