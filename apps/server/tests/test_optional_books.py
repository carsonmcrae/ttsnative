# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the optional Windows book catalog, pinned downloads and local storage controls.

Scope: A staged catalog with no EPUB files, user opt-in, import and reuse, hash/size failures, and
removing cached book bytes without deleting a personal library document.
Does NOT belong: Content licensing checks or the packaging script itself.
"""

from __future__ import annotations

import errno
import hashlib
import shutil
from collections.abc import Iterator
from dataclasses import replace
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine
from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services, build_services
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
    bible = next(work for work in works if work["workId"] == "world-english-bible")
    assert initial == {
        "enabled": False,
        "bundled": False,
        "bundledCount": 0,
        "bundledBytes": 0,
        "downloadedCount": 0,
        "downloadedBytes": 0,
        "libraryCount": 0,
        "libraryBytes": 0,
    }
    assert bible["downloadRequired"] and not bible["bundled"]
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


def test_local_only_open_cannot_start_a_download(packaged: TestClient, downloads: list[httpx.URL]) -> None:
    assert packaged.put(f"{BASE}/settings", json={"enabled": True}).status_code == 200
    books = packaged.app.state.services.catalog  # type: ignore[attr-defined]
    with pytest.raises(ConflictError, match="review and approve its download"):
        books.open(BOOK, allow_download=False)
    assert not downloads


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


def test_cache_removal_preserves_personalization_playback_and_restart(
    packaged: TestClient, downloads: list[httpx.URL], settings: Settings, services: Services
) -> None:
    assert packaged.put(f"{BASE}/settings", json={"enabled": True}).is_success
    opener = f"{BASE}/{BOOK}/open"
    book = packaged.post(opener).json()
    document = "/api/documents/" + book["id"]
    section = packaged.get(document + "/sections/0").json()
    edit = {
        "sectionIndex": 0,
        "paragraphIndex": section["segments"][-1]["paragraphIndex"],
        "expectedVersion": 0,
        "text": "A revision worth keeping.",
    }
    assert packaged.post(document + "/edits", json=edit).is_success
    assert packaged.put(document + "/progress", json={"segmentIndex": 1, "voiceId": "kokoro:alpha"}).is_success
    bookmark = packaged.post(document + "/bookmarks", json={"segmentIndex": 1, "note": "Keep my place"}).json()
    collection = packaged.post("/api/library/collections", json={"name": "Favorites to revisit"}).json()
    assert packaged.put(document + "/shelf", json={"favorite": True, "tags": ["Reading"]}).is_success
    assert packaged.post(
        f"/api/library/collections/{collection['id']}/documents", json={"add": [book["id"]], "remove": []}
    ).is_success
    shelf = packaged.get(document).json()["shelf"]
    assert shelf["favorite"] and shelf["tags"] == ["Reading"] and shelf["collectionIds"] == [collection["id"]]
    audio = packaged.get(document + "/segments/1/audio", params={"voice": "kokoro:alpha"})
    audio_url = audio.headers["X-Audio-Url"]

    assert _storage_totals(packaged, "books") == (1, book["retainedSourceBytes"])
    assert _storage_totals(packaged, "edits")[0] == 1
    originals = packaged.get("/api/system/storage/originals/items").json()["items"]
    assert originals[0]["bundledWorkId"] == BOOK and originals[0]["bytes"] == book["retainedSourceBytes"]
    reading = _storage_totals(packaged, "reading_text")
    assert reading[0] == 1 and reading[1] > 0

    assert packaged.put(f"{BASE}/{BOOK}/hidden", json={"hidden": True}).is_success
    assert _storage_totals(packaged, "books")[0] == 1
    with services.audio_cache.reserve(audio_url.rsplit("/", 1)[-1]):
        assert packaged.delete(f"{BASE}/downloads", params={"workId": BOOK}).is_success
        assert packaged.get(audio_url).content == audio.content
        assert packaged.get(document + "/segments/2/audio", params={"voice": "kokoro:alpha"}).is_success
    assert _storage_totals(packaged, "books") == (0, 0)
    assert _storage_totals(packaged, "reading_text") == reading
    assert packaged.put(f"{BASE}/settings", json={"enabled": False}).is_success
    assert packaged.post(opener).json()["id"] == book["id"]
    assert packaged.post(opener, params={"refreshDownload": True}).json()["error"]["code"] == "books_disabled"

    config = settings.model_copy(update={"bundled_books": False})
    rebuilt = build_services(config, engine_factory=lambda _s, _m: [FakeEngine()])
    with TestClient(
        create_app(config, services=rebuilt), client=("127.0.0.1", 50000), headers={"X-LTTS-Client": "web"}
    ) as restarted:
        status = restarted.get(f"{BASE}/settings").json()
        assert not status["enabled"] and status["downloadedBytes"] == 0
        assert status["libraryBytes"] == book["retainedSourceBytes"]
        assert restarted.put(f"{BASE}/settings", json={"enabled": True}).is_success
        restored = restarted.post(opener, params={"refreshDownload": True}).json()
        assert restored["id"] == book["id"] and restored["progress"]["segmentIndex"] == 1
        assert restored["shelf"] == shelf
        assert restarted.get(document + "/bookmarks").json() == [bookmark]
        assert restarted.get(document + "/editor").json()["history"][0]["after"] == edit["text"]
        assert [
            work["downloaded"] for work in restarted.get(BASE).json() if work["workId"] == BOOK and work["hidden"]
        ] == [True]
        assert restarted.delete(f"{BASE}/downloads").is_success
        assert restarted.get(document).is_success
        assert _storage_totals(restarted, "books") == (0, 0)
    assert len(downloads) == 2


class InterruptedBook(httpx.SyncByteStream):
    def __iter__(self) -> Iterator[bytes]:
        yield b"some of the EPUB"
        raise httpx.ReadError("download interrupted")


def test_interrupted_book_download_publishes_nothing(
    packaged: TestClient, settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    transport = httpx.MockTransport(lambda _: httpx.Response(200, stream=InterruptedBook()))
    monkeypatch.setattr(book_download, "default_client", lambda: httpx.Client(transport=transport))
    assert packaged.put(f"{BASE}/settings", json={"enabled": True}).is_success
    opened = packaged.post(f"{BASE}/{BOOK}/open")
    assert opened.status_code == 409 and opened.json()["error"]["code"] == "book_download_failed"
    assert list((settings.resolved_data_dir / "included-books").iterdir()) == []
    assert packaged.get("/api/documents").json() == []


def test_book_disk_space_before_and_during_save(
    packaged: TestClient, settings: Settings, downloads: list[httpx.URL], monkeypatch: pytest.MonkeyPatch
) -> None:
    assert packaged.put(f"{BASE}/settings", json={"enabled": True}).is_success
    opener = f"{BASE}/{BOOK}/open"
    folder = settings.resolved_data_dir / "included-books"
    with monkeypatch.context() as blocked:
        usage = shutil.disk_usage(settings.resolved_data_dir)
        blocked.setattr(shutil, "disk_usage", lambda _: usage._replace(free=0))
        response = packaged.post(opener)
        assert response.status_code == 507 and not downloads
    path_replace = Path.replace

    def disk_full(path: Path, target: Path) -> Path:
        if path.suffix == ".part":
            raise OSError(errno.ENOSPC, "disk full")
        return path_replace(path, target)

    with monkeypatch.context() as blocked:
        blocked.setattr(Path, "replace", disk_full)
        response = packaged.post(opener)
        assert response.status_code == 507 and response.json()["error"]["code"] == "insufficient_disk_space"
        assert list(folder.iterdir()) == [] and len(downloads) == 1
        assert packaged.get("/api/documents").json() == []

    write = Path.write_bytes

    def full_during_import(path: Path, data: bytes) -> int:
        if path.suffix == ".upload":
            write(path, data[:32])
            raise OSError(errno.ENOSPC, "disk full")
        return write(path, data)

    with monkeypatch.context() as blocked:
        blocked.setattr(Path, "write_bytes", full_during_import)
        response = packaged.post(opener)
        assert response.status_code == 507 and response.json()["error"]["code"] == "insufficient_disk_space"
        assert not list(settings.path("tmp").glob("*.upload"))
        assert _storage_totals(packaged, "books")[0] == 1 and len(downloads) == 2
    assert packaged.post(opener).status_code == 201 and len(downloads) == 2


def test_locked_download_does_not_delete_its_library_copy(
    packaged: TestClient, downloads: list[httpx.URL], monkeypatch: pytest.MonkeyPatch
) -> None:
    assert packaged.put(f"{BASE}/settings", json={"enabled": True}).is_success
    book = packaged.post(f"{BASE}/{BOOK}/open").json()
    document = "/api/documents/" + book["id"]
    unlink = Path.unlink

    def locked(path: Path, missing_ok: bool = False) -> None:
        if path.name == f"{BOOK}.epub":
            raise PermissionError("cache in use")
        unlink(path, missing_ok=missing_ok)

    monkeypatch.setattr(Path, "unlink", locked)
    response = packaged.delete(document, params={"removeDownload": True})
    assert response.status_code == 409 and response.json()["error"]["code"] == "book_remove_failed"
    assert packaged.get(document).is_success and len(downloads) == 1
    assert _storage_totals(packaged, "books")[0] == 1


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
