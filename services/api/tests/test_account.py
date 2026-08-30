"""Account export and delete cover every user-owned store."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_export_and_delete_cover_imports_and_watches():
    client.post(
        "/v1/imports",
        json={
            "offers": [
                {
                    "origin": "JFK",
                    "destination": "LAX",
                    "departure_date": "2026-09-16",
                    "program": "aa_aadvantage",
                    "points": 30000,
                    "cabin": "economy",
                    "seats": 1,
                }
            ]
        },
    )
    client.post(
        "/v1/watches",
        json={
            "origin": "JFK",
            "destination": "LAX",
            "start_date": "2026-09-16",
            "end_date": "2026-09-18",
            "label": "weekend",
        },
    )

    exported = client.get("/v1/account/export").json()
    assert len(exported["imports"]) == 1
    assert len(exported["watches"]) == 1
    assert exported["watches"][0]["label"] == "weekend"
    assert any("ephemeral" in n.lower() for n in exported["notes"])

    watch_export = client.get("/v1/watches/export").json()
    assert len(watch_export) == 1

    deleted = client.delete("/v1/account").json()
    assert deleted["imports_deleted"] == 1
    assert deleted["watches_deleted"] == 1
    assert client.get("/v1/imports").json()["total_stored"] == 0
    assert client.get("/v1/watches").json()["watches"] == []
    assert client.get("/v1/account/export").json()["imports"] == []
