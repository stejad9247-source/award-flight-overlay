# amex.point.me fixtures

Human-captured HTML only. See [`docs/fixture-capture.md`](../../../../../docs/fixture-capture.md).

## Index

| id | route | date | state | notes |
|----|-------|------|-------|-------|
| _(none yet)_ | | | | Awaiting human capture |

## Capture checklist (summary)

1. Log in yourself in a normal browser — **do not** automate or share cookies.
2. Navigate to the award/transfer view; strip personal identifiers from the saved HTML.
3. Save HTML here as `apm_{descriptor}_{state}_{YYYYMMDD}.html`.
4. Add matching `apm_{descriptor}_{state}_{YYYYMMDD}.meta.json`.
5. Optional screenshot under `screenshots/`.
6. Run `pnpm fixtures:validate` — redaction failures are hard errors for this directory.
7. Update the index table above.

## Compliance

- Never commit session cookies, Authorization headers, or account numbers.
- Put your name/email in repo-root `.fixture-blocklist` (gitignored) so validate fails if they leak.
- No live points.me / Amex automation in this repo (ADR-009).
