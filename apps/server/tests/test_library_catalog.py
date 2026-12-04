# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Tests for the bundled literary catalog: what ships, its rights records, and opening a work.

Scope: Every work's file and cover match the catalog's checksums and the app's own EPUB extractor reads
it without warnings, with the recorded chapters, a title, an author, verse that keeps its lines and no
address pointing anywhere; every rights record names its evidence, a date and whether it holds
worldwide; covers are JPEGs. The API lists the works, opens one through the ordinary pipeline (once:
opening it again returns the same document), links it, fills in author, description, cover, type and
genres, hides and shows a work, serves covers and credits, refuses unknown works and a tampered file,
and deleting the document unlinks the work. A paired device's open counts as costly work.
Does NOT belong: Organising the library (test_library_organization.py) or immersive presets.
"""

from __future__ import annotations

import errno
import io
import json
import re
import shutil
import zipfile
from itertools import chain
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from conftest import FakeEngine
from ltts.config import Settings
from ltts.container import Services, build_services
from ltts.documents.extract_epub import extract_epub_file
from ltts.documents.structures import ExtractionLimits
from ltts.errors import ConflictError, NotFoundError
from ltts.lan.policy import costly
from ltts.library import book_download
from ltts.library import catalog as catalog_module
from ltts.library.catalog import CHARS_PER_WORD, Catalog, LibraryStores, load_catalog, shipped_files

LIMITS = ExtractionLimits(10_000_000, 10_000, 10_000, 200 * 1024 * 1024, 500)
ALICE = "alices-adventures-in-wonderland"
BIBLE = "world-english-bible"
POE_POEMS = "poe-selected-poems"
WORKS = catalog_module.load_catalog()[1]
PACKAGE = catalog_module._package()  # the tests read the shipped data directly


def test_catalog_copy_tolerates_unshipped_asset_folders(tmp_path: Path) -> None:
    source = tmp_path / "source"
    destination = tmp_path / "destination"
    source.mkdir()
    destination.mkdir()
    for name in ("catalog.json", "CREDITS.md"):
        (source / name).write_bytes(name.encode())
    works = source / "works"
    works.mkdir()
    book = works / "available.epub"
    book.write_bytes(b"available book")

    catalog_module.copy_to(destination, source)

    assert list(shipped_files(source)) == [book]
    assert list(shipped_files(destination)) == [destination / "works" / book.name]
    assert (destination / "works" / book.name).read_bytes() == book.read_bytes()
    assert (destination / "CREDITS.md").read_bytes() == b"CREDITS.md"


def test_temporary_catalog_epub_cleans_up_after_permission_refusal(tmp_path: Path) -> None:
    staged = tmp_path / "temporary.epub"
    refusal = PermissionError(errno.EACCES, "Book reader could not open the file")
    with pytest.raises(PermissionError) as caught, catalog_module._temporary_epub(staged, b"staged book"):
        assert staged.read_bytes() == b"staged book"
        raise refusal

    assert caught.value is refusal
    assert not staged.exists()


def test_the_catalog_is_complete_and_every_file_matches() -> None:
    version, works = load_catalog()
    assert version >= 2 and len(works) == 26
    assert len({w.work_id for w in works}) == len(works)
    shipped = {path.name for path in shipped_files()}
    for work in works:
        assert Path(work.file).name in shipped
        assert work.authors and work.title and work.sort_title
        assert work.rights.evidence and re.fullmatch(r"\d{4}-\d{2}-\d{2}", work.rights.verified_on)
        if work.work_id != BIBLE:
            _assert_expired_copyright(work)
        assert work.edition["source_url"].startswith("https://") and work.edition["source_sha256"]
        if work.cover:
            if work.work_id == BIBLE:
                assert "CC0 1.0" in work.cover["rights"] and "Original TTSNative" in work.cover["design"]
            else:
                assert "died" in work.cover["rights"] or "unknown artist" in work.cover["rights"]
            assert PACKAGE.joinpath(*work.cover["file"].split("/")).read_bytes()[:3] == b"\xff\xd8\xff"
        else:
            assert work.cover_note
    total = sum(path.stat().st_size for path in shipped_files())
    assert total < 8 * 1024 * 1024, f"the catalog has grown to {total / 1024 / 1024:.1f} MB"


def _assert_expired_copyright(work: catalog_module.CatalogWork) -> None:
    rights = work.rights
    assert work.first_published < 1930
    assert rights.scope.startswith("Public domain in the United States") and "95 years" in rights.us_basis
    people: chain[catalog_module.Author | catalog_module.Contributor] = chain(work.authors, work.contributors)
    deaths = [person.died for person in people if person.died is not None]
    latest = rights.latest_death
    if rights.cleared_term_years == 100:
        assert latest is not None and latest == max(deaths) and latest + 100 < 2026 and rights.caveat is None
    elif rights.cleared_term_years == 70:
        assert latest is not None and latest == max(deaths) and latest + 70 < 2026
        assert rights.caveat and "Mexico" in rights.caveat
    else:
        assert rights.scope == "Public domain in the United States." and rights.caveat


@pytest.mark.parametrize("work", WORKS, ids=[w.work_id for w in WORKS])
def test_every_shipped_book_reads_cleanly(work: catalog_module.CatalogWork, tmp_path: Path) -> None:
    path = Path(str(PACKAGE.joinpath(*work.file.split("/"))))
    extraction = extract_epub_file(path, None, LIMITS)
    assert extraction.warnings == []
    assert extraction.title == work.title
    assert [s.title for s in extraction.sections] == [c["title"] for c in work.chapters]
    text = " ".join(block.text for section in extraction.sections for block in section.blocks)
    assert "Standard Ebooks" not in text and "Project Gutenberg" not in text and "Gutenberg" not in text
    with zipfile.ZipFile(path) as book:
        for name in book.namelist():
            if name.endswith(".xhtml"):
                page = book.read(name).decode("utf-8")
                assert "<img" not in page and "<script" not in page and 'href="http' not in page, name
    assert work.word_count > 1000


def test_bible_can_open_in_the_optional_catalog_under_default_limits(
    settings: Settings, services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    package = tmp_path / "optional"
    package.mkdir()
    catalog_module.copy_to(package)
    for epub in (package / "works").glob("*.epub"):
        epub.unlink()
    stores = LibraryStores(services.document_service, services.document_repo, services.details, services.shelf)
    config = settings.model_copy(update={"bundled_books": False})
    optional = Catalog(config, services.db, stores, package)
    work = optional.work(BIBLE)
    url = work.download_url
    assert url and work.text_chars and work.text_chars > settings.max_text_chars
    assert url.endswith("/v2.6.0-books.1/apps/server/src/ltts/library/works/world-english-bible.epub")
    assert optional.included_status().bundled_bytes == optional.included_status().downloaded_bytes == 0
    assert not optional.enabled()
    assert work.rights.licence_url == "https://ebible.org/engwebu/copyright.htm"
    assert work.rights.scope.startswith("Public domain by dedication.")
    calls: list[str] = []

    def download(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        assert request.url == httpx.URL(url)
        return httpx.Response(200, content=PACKAGE.joinpath(*work.file.split("/")).read_bytes())

    monkeypatch.setattr(book_download, "default_client", lambda: httpx.Client(transport=httpx.MockTransport(download)))
    optional.set_enabled(catalog_module.IncludedBooksChoice(enabled=True))
    document = optional.open(BIBLE)
    titles = [section.title for section in document.sections]
    assert len(titles) == 1402 and titles[0] == "Genesis 1" and titles[-1] == "Revelation 22"
    assert titles.index("Tobit 1") < titles.index("Matthew 1") < titles.index("John 3")
    assert document.title == work.title and document.word_count > 900_000 and document.has_cover
    status = optional.included_status()
    assert status.library_count == 1 and status.library_bytes == work.bytes
    assert status.downloaded_count == 1 and status.downloaded_bytes == work.bytes
    restarted = Catalog(config, services.db, stores, package)
    assert restarted.open(BIBLE, refresh_download=True).id == document.id
    assert calls == [url]


def test_book_download_manifest_rejects_a_development_commit() -> None:
    bible = next(work for work in WORKS if work.work_id == BIBLE)
    unretained = (
        "https://raw.githubusercontent.com/carsonmcrae/ttsnative/"
        f"{'a' * 40}/apps/server/src/ltts/library/works/world-english-bible.epub"
    )
    with pytest.raises(ValueError, match="download_url"):
        catalog_module.CatalogWork.model_validate({**bible.model_dump(by_alias=False), "download_url": unretained})


def test_the_same_bible_epub_uploaded_manually_has_the_ordinary_extraction_limit(loopback_client: TestClient) -> None:
    work = next(work for work in WORKS if work.work_id == BIBLE)
    response = loopback_client.post(
        "/api/documents/upload",
        params={"filename": f"{BIBLE}.epub", "verifiedTextChars": str(work.text_chars)},
        content=PACKAGE.joinpath(*work.file.split("/")).read_bytes(),
    )
    assert response.status_code == 422 and response.json()["error"]["code"] == "text_limit"


def test_existing_bible_library_copy_survives_switch_to_on_demand(
    settings: Settings, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    services.catalog.set_enabled(catalog_module.IncludedBooksChoice(enabled=True))
    original = services.catalog.open(BIBLE)
    john = next(section for section in original.sections if section.title == "John 3")
    services.document_repo.save_progress(original.id, john.start_segment, "kokoro:alpha")
    config = settings.model_copy(update={"bundled_books": False})
    stores = LibraryStores(services.document_service, services.document_repo, services.details, services.shelf)
    updated = Catalog(config, services.db, stores)
    work = next(work for work in updated.list_all() if work.work_id == BIBLE)
    assert work.document_id == original.id and work.download_required and not work.downloaded
    opener = updated.open(BIBLE)
    assert opener.progress and opener.progress.segment_index == john.start_segment

    epub = PACKAGE.joinpath("works", f"{BIBLE}.epub").read_bytes()
    transport = httpx.MockTransport(lambda _: httpx.Response(200, content=epub))
    monkeypatch.setattr(book_download, "default_client", lambda: httpx.Client(transport=transport))
    refreshed = updated.open(BIBLE, refresh_download=True)
    assert refreshed.id == original.id and refreshed.progress == opener.progress
    assert updated.included_status().downloaded_bytes == len(epub)


@pytest.mark.parametrize("missing", [False, True])
def test_catalog_bible_is_verified_again_immediately_before_import(
    settings: Settings, services: Services, tmp_path: Path, missing: bool
) -> None:
    package = tmp_path / "installed"
    package.mkdir()
    catalog_module.copy_to(package)
    stores = LibraryStores(services.document_service, services.document_repo, services.details, services.shelf)
    installed = Catalog(settings, services.db, stores, package)
    path = package / installed.work(BIBLE).file
    if missing:
        path.unlink()
    else:
        data = path.read_bytes()
        path.write_bytes(bytes([data[0] ^ 1]) + data[1:])
    with pytest.raises(ConflictError) as failure:
        installed.open(BIBLE)
    assert failure.value.code == "book_checksum"
    assert installed.document_for(BIBLE) is None


def test_verse_keeps_its_lines_in_the_poetry_editions() -> None:
    work = next(w for w in WORKS if w.work_id == POE_POEMS)
    extraction = extract_epub_file(Path(str(PACKAGE.joinpath(*work.file.split("/")))), None, LIMITS)
    raven = next(s for s in extraction.sections if s.title == "The Raven")
    assert raven.blocks[0].kind == "heading" and raven.blocks[0].text == "The Raven"
    assert raven.blocks[1].text == "Once upon a midnight dreary, while I pondered, weak and weary,"
    assert raven.blocks[1].line_break and raven.blocks[2].line_break and not raven.blocks[6].line_break
    assert raven.blocks[6].text.endswith("Only this and nothing more.”")


def catalog_of(services: Services) -> Catalog:
    return services.catalog


def test_opening_a_work_reads_it_through_the_pipeline_once(client: TestClient, services: Services) -> None:
    listed = {w["workId"]: w for w in client.get("/api/library/works").json()}
    alice = listed[ALICE]
    assert alice["documentId"] is None and not alice["hidden"] and alice["hasCover"]
    assert alice["chapterCount"] == 13 and alice["estimatedSeconds"] == round(alice["wordCount"] * CHARS_PER_WORD / 15)
    opened = client.post(f"/api/library/works/{ALICE}/open")
    assert opened.status_code == 201, opened.text
    doc = opened.json()
    assert doc["title"] == "Alice’s Adventures in Wonderland" and doc["fileType"] == "epub"
    assert doc["author"] == "Lewis Carroll" and doc["hasCover"] is True
    assert doc["shelf"]["documentType"] == "novel" and doc["shelf"]["genres"] == ["childrens", "fantasy"]
    assert [s["title"] for s in doc["sections"]][:2] == [
        "All in the Golden Afternoon",
        "Chapter 1: Down the Rabbit-Hole",
    ]
    assert client.get(f"/api/documents/{doc['id']}/details").json()["description"].startswith("A young girl")
    again = client.post(f"/api/library/works/{ALICE}/open")
    assert again.status_code == 201 and again.json()["id"] == doc["id"]
    assert len(client.get("/api/documents").json()) == 1
    assert client.get("/api/library/works").json()
    assert {w["workId"]: w["documentId"] for w in client.get("/api/library/works").json()}[ALICE] == doc["id"]
    assert client.get("/api/documents").json()[0]["bundledWorkId"] == ALICE
    # The reader deletes the document like any other; the work is simply not in the library any more.
    assert client.delete(f"/api/documents/{doc['id']}").status_code == 204
    assert catalog_of(services).document_for(ALICE) is None
    reopened = client.post(f"/api/library/works/{ALICE}/open").json()
    assert reopened["id"] != doc["id"]
    assert not list((services.settings.resolved_data_dir / "tmp").glob("*.upload"))


def test_hiding_covers_credits_and_unknown_works(client: TestClient) -> None:
    hidden = client.put(f"/api/library/works/{ALICE}/hidden", json={"hidden": True}).json()
    assert hidden["hidden"] is True
    assert client.put(f"/api/library/works/{ALICE}/hidden", json={"hidden": True}).json()["hidden"] is True
    assert next(w for w in client.get("/api/library/works").json() if w["workId"] == ALICE)["hidden"]
    assert client.put(f"/api/library/works/{ALICE}/hidden", json={"hidden": False}).json()["hidden"] is False
    cover = client.get(f"/api/library/works/{ALICE}/cover")
    assert cover.status_code == 200 and cover.headers["content-type"] == "image/jpeg"
    assert cover.content[:3] == b"\xff\xd8\xff"
    plain = next(w["workId"] for w in client.get("/api/library/works").json() if not w["hasCover"])
    assert client.get(f"/api/library/works/{plain}/cover").json()["error"]["code"] == "cover_not_found"
    assert client.get("/api/library/works/credits").text.startswith("# Credits for the bundled books")
    assert client.post("/api/library/works/not-a-work/open").json()["error"]["code"] == "work_not_found"
    assert client.get("/api/library/works/BAD_ID/cover").status_code == 422
    assert costly("POST", f"/api/library/works/{ALICE}/open") and not costly("GET", "/api/library/works")


def test_a_tampered_or_missing_file_leaves_the_work_out(
    tmp_path: Path, settings: Settings, engines: dict[str, FakeEngine]
) -> None:
    folder = tmp_path / "catalog"
    folder.mkdir()
    catalog_module.copy_to(folder)
    works = json.loads((folder / "catalog.json").read_text("utf-8"))["works"]
    (folder / "works" / f"{ALICE}.epub").write_bytes(b"not the book")
    (folder / "covers" / "the-time-machine.jpg").unlink()
    (folder / "works" / "the-wonderful-wizard-of-oz.epub").unlink()
    services = build_services(settings, isolate_extraction=False, engine_factory=lambda _s, _m: list(engines.values()))
    tampered = Catalog(settings, services.db, LibraryStores(services.document_service, services.document_repo,
                                                           services.details, services.shelf), package=folder)  # fmt: skip
    kept = {w.work_id for w in tampered.works}
    assert ALICE not in kept and "the-time-machine" not in kept and "the-wonderful-wizard-of-oz" not in kept
    assert len(kept) == len(works) - 3
    with pytest.raises(NotFoundError):
        tampered.work(ALICE)
    # A work without a cover opens without one, and its plain-cover note explains why.
    willows = tampered.open("the-wind-in-the-willows")
    assert willows.has_cover is False and willows.author == "Kenneth Grahame"
    assert next(w for w in tampered.list_all() if w.work_id == "the-wind-in-the-willows").cover_note
    shutil.rmtree(folder)


def test_the_library_limit_applies_to_bundled_books(
    client: TestClient, services: Services, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(services.settings, "max_documents", 1)
    client.post("/api/documents/text", json={"text": "One. Two.", "title": "Mine"})
    refused = client.post(f"/api/library/works/{ALICE}/open")
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "document_limit"
    assert services.catalog.document_for(ALICE) is None


def test_credits_name_every_work_and_its_cover() -> None:
    text = PACKAGE.joinpath("CREDITS.md").read_text("utf-8")
    for work in WORKS:
        assert work.title in text
        if work.cover:
            assert work.cover["artwork"].split(",")[0] in text
    archive = io.BytesIO(PACKAGE.joinpath(*WORKS[0].file.split("/")).read_bytes())
    with zipfile.ZipFile(archive) as book:
        assert book.infolist()[0].filename == "mimetype" and book.infolist()[0].compress_type == zipfile.ZIP_STORED
