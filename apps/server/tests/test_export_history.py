# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify bounded, searchable export history through the ordinary local app API.

Scope: Backward-compatible recent list, long histories, strong search matching, and paging order.
Does NOT belong: Running exports and managing their files.
"""

from __future__ import annotations

import json
from typing import Any

import pytest
from fastapi.testclient import TestClient

from export_support import document, request
from ltts.container import Services

HISTORY = "/api/exports/history"


def _jobs(page: dict[str, Any]) -> list[str]:
    return [item["job"]["id"] for item in page["items"]]


def _seed(services: Services, doc_id: str) -> None:
    rows = []
    for number in range(28):
        status = {0: "running", 1: "paused", 2: "failed", 3: "interrupted", 4: "canceled", 26: "queued"}.get(
            number, "succeeded"
        )
        payload = request(doc_id)
        payload["title"] = f"Book {number}"
        filename = f"Book {number}.wav"
        if number == 5:
            payload.update({"title": "Straße auf Café", "format": "m4b"})
            filename = "Final narration.m4b"
        if number == 6:
            del payload["title"]
            del payload["format"]
        stamp = f"2026-03-{max(1, number):02d}T12:00:00+00:00"
        rows.append((
            f"{number:032x}", "voice-build" if number == 27 else "export", status, json.dumps(payload),
            json.dumps({"filename": filename}) if status == "succeeded" else None, stamp, stamp,
        ))  # fmt: skip
    with services.db.connect() as conn:
        conn.executemany("INSERT INTO jobs VALUES (?, ?, ?, 0, 'Fixture job', ?, ?, NULL, ?, ?)", rows)


def test_history_shows_older_exports_and_preserves_legacy_active_jobs(client: TestClient, services: Services) -> None:
    _seed(services, document(client))
    recent = client.get("/api/exports").json()
    assert len(recent) == 21
    assert {item["job"]["status"] for item in recent} >= {"running", "queued"}
    assert "Straße auf Café" not in [item["title"] for item in recent]

    expected = [3, 2, 1, *range(25, 3, -1)]
    for offset in (0, 10, 20):
        result = client.get(HISTORY, params={"offset": offset})
        assert result.status_code == 200
        page = result.json()
        assert page["total"] == 25
        assert _jobs(page) == [f"{number:032x}" for number in expected[offset : offset + 10]]
    assert client.get(HISTORY, params={"offset": 25}).json() == {"items": [], "total": 25}


def test_search_matches_folded_words_across_title_file_type_and_status(client: TestClient, services: Services) -> None:
    _seed(services, document(client))
    query = "STRASSE cafe\u0301   narration audiobook READY"
    result = client.get(HISTORY, params={"q": query, "limit": 1}).json()
    assert result["total"] == 1 and result["items"][0]["title"] == "Straße auf Café"
    assert client.get(HISTORY, params={"q": "%"}).json() == {"items": [], "total": 0}
    assert client.get(HISTORY, params={"q": "untitled mp3"}).json()["total"] == 1


@pytest.mark.parametrize("params", [{"offset": -1}, {"offset": 100_001}, {"limit": 0}, {"limit": 51}, {"q": "x" * 161}])
def test_history_query_is_bounded(client: TestClient, params: dict[str, str | int]) -> None:
    assert client.get(HISTORY, params=params).status_code == 422
