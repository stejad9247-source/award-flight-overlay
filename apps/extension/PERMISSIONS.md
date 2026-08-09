# Manifest permission inventory (P3-T1)

Every MV3 permission must stay justified. Diff baseline: empty host allowlist shell.

| Permission / host | Why |
|-------------------|-----|
| `storage` | Persist last selected itinerary for the side panel; API offline flag |
| `sidePanel` | Primary details UX (ADR-008) |
| `https://www.google.com/travel/flights/*` | Content script injection + DOM read on Google Flights only |
| `http://127.0.0.1:8791/*` | Background service worker proxies match/search/diagnostic calls (loopback only) |
| `http://localhost:8791/*` | Alternate loopback spelling for local API |

**Explicitly not requested:** `tabs` (broad), `<all_urls>`, scripting, webRequest, cookies, identity, geolocation, or any non-GF host.

Content script `matches` mirror the GF host patterns so the script cannot run elsewhere.
