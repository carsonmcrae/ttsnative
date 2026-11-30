# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the OS share target uses authenticated browser navigation and the normal importer.

Scope: Browser request metadata, a bounded single multipart document, LAN pairing and upload limits.
Does NOT belong: Installing or registering the PWA on a physical Android device.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from lan_support import FakeListener, paired, phone
from ltts.container import Services
from ltts.lan.policy import SHARE_PATH, WorkBudget

NAVIGATION = {"Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"}
FILES = {"document": ("Share test.txt", b"Hello from the file picker.", "text/plain")}


def test_browser_multipart_navigation_imports_and_opens_the_real_document(client: TestClient) -> None:
    response = client.post(SHARE_PATH, files=FILES, headers={**NAVIGATION, "Origin": "null"}, follow_redirects=False)
    assert response.status_code == 303
    location = response.headers["location"]
    assert location.startswith("/read/")
    document_id = location.removeprefix("/read/")
    doc = client.get(f"/api/documents/{document_id}").json()
    assert doc["filename"] == "Share test.txt"
    assert doc["segmentCount"] == 1


@pytest.mark.parametrize(
    "headers",
    [
        {"Sec-Fetch-Site": "cross-site"},
        {"Sec-Fetch-Site": "same-site"},
        {"Sec-Fetch-Mode": "cors"},
        {"Sec-Fetch-Dest": "empty"},
        {"Origin": "http://different.test"},
    ],
)
def test_refuses_untrusted_navigation(client: TestClient, headers: dict[str, str]) -> None:
    response = client.post(SHARE_PATH, files=FILES, headers={**NAVIGATION, **headers}, follow_redirects=False)
    assert response.status_code == 403
    assert client.get("/api/documents").json() == []


@pytest.mark.parametrize(
    "files",
    [
        {"another": ("file.txt", b"Wrong field", "text/plain")},
        {"document": (None, "Text field")},
        {"document": ("x" * 256, b"Filename too long", "text/plain")},
        {"document": ("empty.txt", b"", "text/plain")},
        [("document", ("first.txt", b"One")), ("document", ("second.txt", b"Two"))],
    ],
)
def test_requires_one_named_file(client: TestClient, files) -> None:  # type: ignore[no-untyped-def]
    response = client.post(SHARE_PATH, files=files, headers=NAVIGATION, follow_redirects=False)
    assert response.headers["location"] == f"{SHARE_PATH}?reason=file"
    assert client.get("/api/documents").json() == []


def test_reports_a_regular_import_refusal(client: TestClient) -> None:
    files = {"document": ("not-a-document.exe", b"Some bytes", "application/octet-stream")}
    response = client.post(SHARE_PATH, files=files, headers=NAVIGATION, follow_redirects=False)
    assert response.headers["location"] == f"{SHARE_PATH}?reason=upload"


def test_limits_multipart_framing_and_individual_file_size(client: TestClient, services: Services) -> None:
    cap = services.settings.max_upload_bytes
    for overage in (1, 64 * 1024):
        files = {"document": ("too-big.txt", b"x" * (cap + overage), "text/plain")}
        response = client.post(SHARE_PATH, files=files, headers=NAVIGATION, follow_redirects=False)
        assert response.headers["location"] == f"{SHARE_PATH}?reason=file"
    plain = client.post(SHARE_PATH, content="wrong encoding", headers=NAVIGATION, follow_redirects=False)
    assert plain.headers["location"] == f"{SHARE_PATH}?reason=file"


def test_only_paired_lan_devices_can_share_and_upload_uses_the_work_budget(
    client: TestClient, services: Services
) -> None:
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    services.lan.budget = WorkBudget(limit=1)
    headers = {**NAVIGATION, "Sec-Fetch-Site": "none", "Origin": "null"}
    unpaired = phone(client).post(SHARE_PATH, files=FILES, headers=headers, follow_redirects=False)
    assert unpaired.headers["location"] == f"{SHARE_PATH}?reason=pair"
    with_device = paired(client, services)
    accepted = with_device.post(SHARE_PATH, files=FILES, headers=headers, follow_redirects=False)
    assert accepted.headers["location"].startswith("/read/")
    limited = with_device.post(SHARE_PATH, files=FILES, headers=headers, follow_redirects=False)
    assert limited.status_code == 429
