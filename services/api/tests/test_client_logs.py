"""Client log intake smoke test."""

from __future__ import annotations


def test_client_log_ingest(client):
    res = client.post(
        "/v1/client-logs",
        json={
            "event": "EXTRACTION_FAILURE",
            "details": {"message": "fixture expected results", "html": "SHOULD_STRIP"},
            "source": "extension",
            "url": "https://www.google.com/travel/flights",
        },
    )
    assert res.status_code == 200, res.text
    assert res.json()["ok"] is True
