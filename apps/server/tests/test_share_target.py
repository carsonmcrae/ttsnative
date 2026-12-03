# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the OS share target uses authenticated browser navigation and the normal importer.

Scope: Browser request metadata, a streamed single multipart document, LAN pairing and work limits.
Does NOT belong: Installing or registering the PWA on a physical Android device.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from builders import make_padded_pdf
from lan_support import FakeListener, paired, phone
from ltts.common import MB
from ltts.container import Services
from ltts.documents.share import _file_body, _file_header
from ltts.errors import DocumentExtractionError, InsufficientStorageError
from ltts.lan.policy import SHARE_PATH, WorkBudget

NAVIGATION = {"Sec-Fetch-Site": "same-origin", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"}
FILES = {"document": ("Share test.txt", b"Hello from the file picker.", "text/plain")}
MULTIPART = "multipart/form-data; boundary=doc"
FILE_HEADERS = b'--doc\r\nContent-Disposition: form-data; name="document"; filename="book.txt"\r\n\r\n'
DOCUMENT = b"A document shared with the reader.\r\n--doc--"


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


def test_rejects_non_multipart_and_truncated_share(client: TestClient, services: Services) -> None:
    plain = client.post(SHARE_PATH, content="wrong encoding", headers=NAVIGATION, follow_redirects=False)
    assert plain.headers["location"] == f"{SHARE_PATH}?reason=file"
    headers = {**NAVIGATION, "Content-Type": MULTIPART}
    truncated = FILE_HEADERS + b"partial" * 200
    response = client.post(SHARE_PATH, content=truncated, headers=headers, follow_redirects=False)
    assert response.headers["location"] == f"{SHARE_PATH}?reason=file"
    assert not list(services.settings.path("tmp").glob("*.upload"))


@pytest.mark.parametrize(
    ("content_type", "chunks"),
    [
        ("text/plain; boundary=doc", [FILE_HEADERS, DOCUMENT]),
        ("multipart/form-data; boundary=" + "a" * 71, [FILE_HEADERS, DOCUMENT]),
        (MULTIPART, [FILE_HEADERS.removesuffix(b"\r\n\r\n")]),
        (MULTIPART, [b"--different" + FILE_HEADERS[5:], DOCUMENT]),
        (MULTIPART, [b"--doc\r\nX-Metadata: " + b"a" * (64 * 1024) + b"\r\n\r\n", DOCUMENT]),
        (MULTIPART, [FILE_HEADERS, DOCUMENT, b"some trailing text"]),
        (MULTIPART, [FILE_HEADERS, DOCUMENT, b"x"]),
    ],
    ids=[
        "not-multipart",
        "invalid-boundary",
        "missing-header-end",
        "wrong-delimiter",
        "long-header",
        "tail",
        "bad-tail",
    ],
)
def test_malformed_share_never_commits_or_leaves_a_partial_file(
    client: TestClient, services: Services, content_type: str, chunks: list[bytes]
) -> None:
    response = client.post(
        SHARE_PATH, content=iter(chunks), headers={**NAVIGATION, "Content-Type": content_type}, follow_redirects=False
    )
    assert response.status_code == 303
    assert response.headers["location"] == f"{SHARE_PATH}?reason=file"
    assert client.get("/api/documents").json() == []
    assert not list(services.settings.path("tmp").glob("*.upload"))


def test_share_keeps_boundary_like_file_bytes_when_stream_chunks_split_every_delimiter() -> None:
    async def read() -> bytes:
        marker = b"--doc"
        content = b"first\r\n--doc_suffix\r\nlast"
        body = marker + b'\r\nContent-Disposition: form-data; name="document"; filename="book.txt"\r\n\r\n'
        body += content + b"\r\n" + marker + b"--\r\n"

        async def chunks() -> AsyncIterator[bytes]:
            for index in range(len(body)):
                yield body[index : index + 1]

        stream = chunks()
        name, remainder = await _file_header(stream, marker)
        assert name == "book.txt"
        return b"".join([chunk async for chunk in _file_body(stream, marker, remainder)])

    assert asyncio.run(read()) == b"first\r\n--doc_suffix\r\nlast"


def test_paired_device_can_share_and_upload_above_the_warning_threshold(
    client: TestClient, services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(services.settings, "max_upload_mb", 1)
    services.lan.listener = FakeListener()  # type: ignore[assignment]
    device = paired(client, services)
    pdf = make_padded_pdf(tmp_path / "Oversize.pdf", [["This illustrates a large PDF from a paired phone."]], 2 * MB)
    with pdf.open("rb") as handle:
        share = device.post(
            SHARE_PATH,
            files={"document": (pdf.name, handle, "application/pdf")},
            headers={**NAVIGATION, "Origin": "null"},
            follow_redirects=False,
        )
    assert share.headers["location"].startswith("/read/")
    with pdf.open("rb") as handle:
        direct = device.post(
            "/api/documents/upload", params={"filename": pdf.name}, content=iter(lambda: handle.read(MB), b"")
        )
    assert direct.status_code == 201 and direct.json()["sizeBytes"] == pdf.stat().st_size


@pytest.mark.parametrize(
    "reason,error",
    [
        ("disk", InsufficientStorageError("local detail")),
        ("processing", DocumentExtractionError("local detail", code="page_limit")),
        ("upload", OSError("local filesystem detail")),
    ],
)
def test_share_redirects_with_a_safe_specific_error(
    client: TestClient, services: Services, reason: str, error: Exception, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(*_args):  # type: ignore[no-untyped-def]
        raise error

    monkeypatch.setattr(services.document_service, "ingest_file", refuse)
    reply = client.post(SHARE_PATH, files=FILES, headers=NAVIGATION, follow_redirects=False)
    assert reply.headers["location"] == f"{SHARE_PATH}?reason={reason}"
    assert not list(services.settings.path("tmp").glob("*.upload"))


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
