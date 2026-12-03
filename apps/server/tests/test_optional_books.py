# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the optional Windows book catalog, pinned downloads and local storage controls.

Scope: A staged catalog with no EPUB files, user opt-in, import and reuse, hash/size failures, and
removing cached book bytes without deleting a personal library document.
Does NOT belong: Content licensing checks or the packaging script itself.
"""

from __future__ import annotations

import hashlib
from collections.abc import Iterator
from dataclasses import replace
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services
from ltts.errors import ConflictError
from ltts.library import book_download, catalog

BASE = "/api/library/works"
BOOK = "the-time-machine"


@pytest.fixture
def packaged(settings: Settings, services: Services, tmp_path: Path) -> Iterator[TestClient]:
    package = tmp_path / "optional-catalog"
    package.mkdir()
    catalog.copy_to(package)
    for file in (package / "works").glob("*.epub"):
        file.unlink()
    config = settings.model_copy(update={"bundled_books": False})
    stores = catalog.LibraryStores(services.document_service, services.document_repo, services.details, services.shelf)
    replacement = replace(services, catalog=catalog.Catalog(config, services.db, stores, package=package))
    app = create_app(config, services=replacement)
    with TestClient(app, client=("127.0.0.1", 50000), headers={"X-LTTS-Client": "web"}) as client:
        yield client


@pytest.fixture
def downloads(monkeypatch: pytest.MonkeyPatch) -> list[httpx.URL]:
    calls: list[httpx.URL] = []

    def download(request: httpx.Request) -> httpx.Response:
        calls.append(request.url)
        filename = request.url.path.rsplit("/", 1)[-1]
        assert str(request.url) == f"{book_download._ORIGIN}{filename}"
        data = catalog._package().joinpath("works", filename).read_bytes()
        return httpx.Response(200, content=data)

    monkeypatch.setattr(book_download, "default_client", lambda: httpx.Client(transport=httpx.MockTransport(download)))
    return calls


def _storage_totals(client: TestClient, category: str) -> tuple[int, int]:
    response = client.get("/api/system/storage")
    assert response.status_code == 200
    row = next(row for row in response.json()["categories"] if row["category"] == category)
    return row["count"], row["bytes"]


def test_explore_books_supplied_with_the_app_are_not_on_demand_downloads(client: TestClient) -> None:
    works = client.get(BASE).json()
    assert len(works) == 26
    status = client.get(f"{BASE}/settings").json()
    assert status["bundled"] and status["bundledCount"] == len(works)
    assert status["bundledBytes"] == sum(work["fileBytes"] for work in works)
    assert _storage_totals(client, "books") == (0, 0)
    assert _storage_totals(client, "originals") == (0, 0)
    assert client.post(f"{BASE}/{BOOK}/open").status_code == 201
    assert _storage_totals(client, "books") == (0, 0)
    originals, source_bytes = _storage_totals(client, "originals")
    assert originals == 1 and source_bytes > 0
    status = client.get(f"{BASE}/settings").json()
    assert status["downloadedCount"] == status["downloadedBytes"] == 0
    assert status["libraryCount"] == 1 and status["libraryBytes"] == source_bytes


def test_windows_opts_in_and_can_remove_or_get_epubs_again(packaged: TestClient, downloads: list[httpx.URL]) -> None:
    initial = packaged.get(f"{BASE}/settings").json()
    works = packaged.get(BASE).json()
    assert len(works) == 26 and not downloads
    offline = next(work for work in works if work["workId"] == "world-english-bible")
    assert initial == {
        "enabled": False,
        "bundled": False,
        "bundledCount": 1,
        "bundledBytes": offline["fileBytes"],
        "downloadedCount": 0,
        "downloadedBytes": 0,
        "libraryCount": 0,
        "libraryBytes": 0,
    }
    assert offline["bundled"] and not offline["downloadRequired"]
    assert packaged.get(f"{BASE}/{BOOK}/cover").status_code == 200
    open_book = f"{BASE}/{BOOK}/open"
    assert packaged.post(open_book).json()["error"]["code"] == "books_disabled"
    assert packaged.put(f"{BASE}/settings", json={"enabled": True}).json()["enabled"] and not downloads
    assert _storage_totals(packaged, "books") == (0, 0)
    response = packaged.post(open_book)
    assert response.status_code == 201 and len(downloads) == 1
    document_path = "/api/documents/" + response.json()["id"]
    cached = packaged.get(f"{BASE}/settings").json()
    assert cached["downloadedCount"] == 1 and cached["downloadedBytes"] > 0
    assert _storage_totals(packaged, "books") == (1, cached["downloadedBytes"])
    assert _storage_totals(packaged, "originals") == (1, cached["downloadedBytes"])
    work = next(item for item in packaged.get(BASE).json() if item["workId"] == BOOK)
    assert not work["downloadRequired"] and not work["bundled"]
    assert work["fileBytes"] == work["libraryBytes"] == work["downloadedBytes"] == cached["libraryBytes"]
    assert response.json()["retainedSourceBytes"] == cached["libraryBytes"]

    assert packaged.delete(document_path).status_code == 204
    cached_copy = packaged.post(open_book).json()
    assert len(downloads) == 1 and cached_copy["id"] != response.json()["id"]
    document_path = "/api/documents/" + cached_copy["id"]
    cleared = packaged.delete(f"{BASE}/downloads").json()
    assert cleared["downloadedCount"] == 0 and cleared["downloadedBytes"] == 0
    assert cleared["libraryCount"] == 1 and cleared["libraryBytes"] == cached["libraryBytes"]
    assert _storage_totals(packaged, "books") == (0, 0)
    assert _storage_totals(packaged, "originals") == (1, cached["downloadedBytes"])
    assert packaged.get(document_path).status_code == 200
    assert packaged.post(open_book).json()["id"] == cached_copy["id"] and len(downloads) == 1
    assert packaged.delete(document_path).status_code == 204
    assert packaged.post(open_book).status_code == 201 and len(downloads) == 2


def test_tampered_local_book_can_be_downloaded_again(
    packaged: TestClient, downloads: list[httpx.URL], settings: Settings
) -> None:
    assert packaged.put(f"{BASE}/settings", json={"enabled": True}).status_code == 200
    folder = settings.resolved_data_dir / "included-books"
    folder.mkdir()
    path = folder / f"{BOOK}.epub"
    path.mkdir()
    assert packaged.get(f"{BASE}/settings").json()["downloadedCount"] == 0
    path.rmdir()
    path.write_bytes(b"Something else")
    assert _storage_totals(packaged, "books") == (1, path.stat().st_size)
    response = packaged.post(f"{BASE}/{BOOK}/open")
    assert response.status_code == 409 and response.json()["error"]["code"] == "book_checksum"
    assert not path.exists() and not downloads
    assert _storage_totals(packaged, "books") == (0, 0)
    assert packaged.post(f"{BASE}/{BOOK}/open").status_code == 201 and len(downloads) == 1


def test_one_download_can_be_removed_and_replaced_without_changing_other_books_or_progress(
    packaged: TestClient, downloads: list[httpx.URL]
) -> None:
    assert packaged.put(f"{BASE}/settings", json={"enabled": True}).status_code == 200
    opener = f"{BASE}/{BOOK}/open"
    first = packaged.post(opener).json()
    second = packaged.post(f"{BASE}/a-christmas-carol/open").json()
    assert len(downloads) == 2
    progress = packaged.put(f"/api/documents/{first['id']}/progress", json={"segmentIndex": 1, "voiceId": None})
    assert progress.status_code == 204
    cleared = packaged.delete(f"{BASE}/downloads", params={"workId": BOOK}).json()
    assert cleared["downloadedCount"] == 1
    works = {work["workId"]: work for work in packaged.get(BASE).json()}
    assert not works[BOOK]["downloaded"] and works["a-christmas-carol"]["downloaded"]
    assert works[BOOK]["downloadedBytes"] == 0 < works[BOOK]["libraryBytes"]
    reopened = packaged.post(opener, params={"refreshDownload": True}).json()
    assert reopened["id"] == first["id"] and reopened["progress"]["segmentIndex"] == 1
    assert len(downloads) == 3
    assert packaged.get(f"/api/documents/{second['id']}").status_code == 200

    first_path = f"/api/documents/{first['id']}"
    assert packaged.delete(first_path, params={"removeDownload": True}).status_code == 204
    assert packaged.get(first_path).status_code == 404
    removed = packaged.get(f"{BASE}/settings").json()
    assert removed["downloadedCount"] == removed["libraryCount"] == 1
    assert removed["downloadedBytes"] == removed["libraryBytes"] == second["retainedSourceBytes"]
    works = {work["workId"]: work for work in packaged.get(BASE).json()}
    assert works[BOOK]["downloadRequired"] and works[BOOK]["documentId"] is None and not works[BOOK]["hidden"]
    readded = packaged.post(opener).json()
    assert len(downloads) == 4 and readded["id"] != first["id"] and readded["progress"] is None
    assert packaged.get(f"/api/documents/{second['id']}").status_code == 200


def test_legacy_book_keeps_its_library_count_without_a_retained_epub(
    loopback_client: TestClient, services: Services
) -> None:
    client = loopback_client
    book = client.post(f"{BASE}/{BOOK}/open").json()
    other = client.post("/api/documents/text", json={"text": "My notes."}).json()
    with services.db.connect() as conn:
        conn.execute("DELETE FROM document_sources WHERE document_id = ?", (book["id"],))
    status = client.get(f"{BASE}/settings").json()
    assert status["libraryCount"] == 1 and status["libraryBytes"] == 0
    document_path = f"/api/documents/{book['id']}"
    assert client.get(document_path).json()["retainedSourceBytes"] == 0
    # A title retired from Explore still has a library copy that can be removed.
    with services.db.connect() as conn:
        conn.execute("UPDATE bundled_documents SET work_id = ? WHERE document_id = ?", ("retired", book["id"]))
    assert client.delete(document_path, params={"removeDownload": True}).status_code == 204
    ordinary_path = f"/api/documents/{other['id']}"
    assert client.delete(ordinary_path, params={"removeDownload": True}).status_code == 404
    assert client.get(ordinary_path).status_code == 200


@pytest.mark.parametrize(
    ("status", "data", "code"),
    [
        (404, b"", "book_download_failed"),
        (200, b"larger", "book_checksum"),
        (200, b"edit", "book_checksum"),
    ],
)
def test_download_rejects_wrong_release_bytes(
    monkeypatch: pytest.MonkeyPatch, status: int, data: bytes, code: str
) -> None:
    transport = httpx.MockTransport(lambda _: httpx.Response(status, content=data))
    monkeypatch.setattr(book_download, "default_client", lambda: httpx.Client(transport=transport))
    with pytest.raises(ConflictError) as failed:
        book_download.download_book(BOOK, 4, hashlib.sha256(b"book").hexdigest())
    assert failed.value.code == code
