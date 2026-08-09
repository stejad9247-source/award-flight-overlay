# Google Flights fixtures

Human-captured HTML only. See [`docs/fixture-capture.md`](../../../../../docs/fixture-capture.md).

## Index

| id | route | date | state | notes |
|----|-------|------|-------|-------|
| _(none yet)_ | | | | Awaiting human capture |

## Capture checklist (summary)

1. Open Google Flights yourself — **do not** automate.
2. Run the search; wait for the intended `state` (results / empty / error).
3. Save HTML here as `gf_{descriptor}_{state}_{YYYYMMDD}.html`.
4. Add matching `gf_{descriptor}_{state}_{YYYYMMDD}.meta.json` (schema in `../fixture-meta.schema.json`).
5. Optional screenshot under `screenshots/`.
6. Run `pnpm fixtures:validate` from repo root.
7. Update the index table above.

## Selector reconnaissance

Fill in after first captures (selectors change; treat as notes, not production code):

| Element | Candidate selector / XPath | Stable? | Notes |
|---------|---------------------------|---------|-------|
| Origin field | | | |
| Destination field | | | |
| Departure date | | | |
| Results list / row | | | |
| Price (cash) | | | |
| Flight number / airline | | | |
| Stops / duration | | | |

## Compliance

- No cookies, tokens, or account HTML in commits.
- Playwright may later **replay** these fixtures offline; never use it to capture live GF.
