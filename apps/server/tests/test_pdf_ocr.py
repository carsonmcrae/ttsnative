# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify optional PDF OCR and its effect on imported document text.

Scope: Executable discovery, PDFium raster input, Tesseract output and error handling, work limits,
and import of image-only and mixed PDFs without requiring Tesseract on every test machine.
Does NOT belong: Text-only PDF geometry or quality measurements for a particular OCR installation.
"""

from __future__ import annotations

import dataclasses
import os
import subprocess
from pathlib import Path
from typing import Any

import pypdfium2 as pdfium
import pytest

from builders import make_pdf
from ltts.documents import extract_pdf, pdf_ocr
from ltts.documents.structures import ExtractionLimits
from ltts.errors import DocumentExtractionError

_LIMITS = ExtractionLimits(100_000, 50, 500, 20 * 1024 * 1024, 200)
_COMMAND = "tesseract.exe" if os.name == "nt" else "tesseract"


@pytest.fixture
def tesseract(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / _COMMAND
    path.touch()
    monkeypatch.setenv("LTTS_TESSERACT", str(path))
    monkeypatch.delenv("LTTS_OCR_LANGUAGE", raising=False)
    return path


def test_discovers_only_a_local_executable(tesseract: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert pdf_ocr.find_tesseract() == tesseract
    monkeypatch.setenv("LTTS_TESSERACT", _COMMAND)
    assert pdf_ocr.find_tesseract() is None
    monkeypatch.setenv("LTTS_TESSERACT", str(tmp_path / "other.exe"))
    assert pdf_ocr.find_tesseract() is None
    monkeypatch.delenv("LTTS_TESSERACT")
    monkeypatch.setattr(pdf_ocr.shutil, "which", lambda _: str(tesseract))
    assert pdf_ocr.find_tesseract() == tesseract
    tesseract.unlink()
    assert pdf_ocr.find_tesseract() is None
    monkeypatch.setattr(pdf_ocr.shutil, "which", lambda _: None)
    assert pdf_ocr.find_tesseract() is None


@pytest.mark.parametrize("mixed", [False, True])
def test_import_recovers_scanned_pages_in_order(
    tesseract: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, *, mixed: bool
) -> None:
    def recognize(command: list[str], **options: Any) -> subprocess.CompletedProcess[bytes]:
        assert command == [str(tesseract), "stdin", "stdout", "-l", "eng+spa"]
        header, size, level, pixels = options["input"].split(b"\n", 3)
        width, height = map(int, size.split())
        assert (header, level) == (b"P5", b"255")
        assert width * height == len(pixels) and max(width, height) <= pdf_ocr.MAX_IMAGE_SIDE
        assert 0 < options["timeout"] <= 10
        return subprocess.CompletedProcess(command, 0, b"  A scanned sentence.  \n\n")

    monkeypatch.setattr(pdf_ocr.subprocess, "run", recognize)
    monkeypatch.setenv("LTTS_OCR_LANGUAGE", "eng+spa")
    source = tmp_path / "scan.pdf"
    source.write_bytes(make_pdf([["This page has native text."] if mixed else [], []], image_only=not mixed))
    result = extract_pdf.extract_pdf_file(source, "Scan", _LIMITS)
    texts = [block.text for section in result.sections for block in section.blocks]
    assert "A scanned sentence." in " ".join(texts)
    if mixed:
        assert "This page has native text." in texts[0]
    assert result.page_count == 2
    assert len(result.warnings) == 1
    assert "Used text recognition" in result.warnings[0]


@pytest.mark.parametrize(
    ("error", "code"),
    [
        (subprocess.TimeoutExpired("ocr", 1), "ocr_timeout"),
        (subprocess.CalledProcessError(1, "ocr"), "ocr_failed"),
        (OSError("could not launch"), "ocr_failed"),
    ],
)
def test_process_failure_has_a_readable_diagnostic(
    tesseract: Path, monkeypatch: pytest.MonkeyPatch, error: Exception, code: str
) -> None:
    def fail(*_: object, **__: object) -> None:
        raise error

    monkeypatch.setattr(pdf_ocr.subprocess, "run", fail)
    with pytest.raises(DocumentExtractionError) as captured:
        pdf_ocr._read(tesseract, b"image", "eng", 2)
    assert captured.value.code == code and "ocr" not in captured.value.message.lower()


def test_failed_ocr_keeps_native_text_in_mixed_imports(
    tesseract: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(*_: object, **__: object) -> None:
        raise subprocess.CalledProcessError(1, str(tesseract))

    monkeypatch.setattr(pdf_ocr.subprocess, "run", fail)
    source = tmp_path / "mixed.pdf"
    source.write_bytes(make_pdf([["A paragraph with enough native text."], []]))
    result = extract_pdf.extract_pdf_file(source, "Mixed", _LIMITS)
    assert result.sections[0].blocks[0].text == "A paragraph with enough native text."
    assert "Tesseract could not read" in result.warnings[0]
    assert "1 of 2 pages" in result.warnings[1]
    source.write_bytes(make_pdf([[]], image_only=True))
    with pytest.raises(DocumentExtractionError) as error:
        extract_pdf.extract_pdf_file(source, "Scan", _LIMITS)
    assert error.value.code == "ocr_failed"


@pytest.mark.parametrize(
    ("indices", "language", "deadline", "text_limit", "code"),
    [
        (list(range(21)), "eng", None, 10, "ocr_page_limit"),
        ([0], "-c argument", None, 10, "ocr_failed"),
        ([0], "eng", 1.0, 10, "ocr_timeout"),
        ([0], "eng", None, 1, "text_limit"),
    ],
)
def test_scan_is_bounded(
    tesseract: Path,
    monkeypatch: pytest.MonkeyPatch,
    indices: list[int],
    language: str,
    deadline: float | None,
    text_limit: int,
    code: str,
) -> None:
    monkeypatch.setenv("LTTS_OCR_LANGUAGE", language)
    monkeypatch.setattr(pdf_ocr, "_read", lambda *_: ["Some text."])
    with (
        pdfium.PdfDocument(make_pdf([[]])) as pdf,
        pytest.raises(DocumentExtractionError) as error,
    ):
        pdf_ocr.read_scanned_pages(tesseract, pdf, indices, deadline=deadline, text_limit=text_limit)
    assert error.value.code == code


@pytest.mark.parametrize("native", [True, False])
def test_invalid_language_keeps_native_pages_or_reports_ocr_failure(
    tesseract: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, *, native: bool
) -> None:
    assert tesseract.exists()
    monkeypatch.setenv("LTTS_OCR_LANGUAGE", "eng/invalid")
    source = tmp_path / "bad-language.pdf"
    text = "This paragraph has native readable text."
    source.write_bytes(make_pdf([[text] if native else [], []], image_only=not native))
    if not native:
        with pytest.raises(DocumentExtractionError) as error:
            extract_pdf.extract_pdf_file(source, "Scan", _LIMITS)
        assert error.value.code == "ocr_failed"
        return
    result = extract_pdf.extract_pdf_file(source, "Mixed", _LIMITS)
    assert result.sections[0].blocks[0].text == text
    assert any("installed Tesseract languages" in warning for warning in result.warnings)


def test_no_recognized_text_is_not_accepted(tesseract: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pdf_ocr, "_read", lambda *_: ["...."])
    source = tmp_path / "scan.pdf"
    source.write_bytes(make_pdf([[]], image_only=True))
    with pytest.raises(DocumentExtractionError) as error:
        extract_pdf.extract_pdf_file(source, "Scan", _LIMITS)
    assert error.value.code == "scanned_pdf" and "text recognition found no readable text" in error.value.message


def test_scan_preserves_a_larger_native_text_layer(
    tesseract: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(pdf_ocr, "_read", lambda *_: ["Tiny."])
    source = tmp_path / "mixed.pdf"
    source.write_bytes(make_pdf([["An ordinary native PDF paragraph."], ["Short native line."]]))
    result = extract_pdf.extract_pdf_file(source, "Mixed", _LIMITS)
    text = " ".join(block.text for section in result.sections for block in section.blocks)
    assert "Short native line." in text and "Tiny." not in text


@pytest.mark.parametrize("bad_size", [True, False])
def test_pdf_render_failures_are_reported(monkeypatch: pytest.MonkeyPatch, *, bad_size: bool) -> None:
    def fail(*_: object, **__: object) -> None:
        raise pdfium.PdfiumError("could not render")

    if bad_size:
        monkeypatch.setattr(pdfium.PdfPage, "get_size", lambda _: (float("inf"), 400))
    monkeypatch.setattr(pdfium.PdfPage, "render", fail)
    with pdfium.PdfDocument(make_pdf([[]])) as pdf, pytest.raises(DocumentExtractionError) as error:
        pdf_ocr._image(pdf, 0)
    assert error.value.code == ("corrupt_document" if bad_size else "ocr_failed")


def test_one_failed_ocr_page_does_not_discard_other_scanned_pages(
    tesseract: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    number = 0

    def recognize(*_: object) -> list[str]:
        nonlocal number
        number += 1
        if number == 2:
            raise DocumentExtractionError("Unreadable scan.", code="ocr_failed")
        return [f"Recovered sentence on page {number}."]

    monkeypatch.setattr(pdf_ocr, "_read", recognize)
    source = tmp_path / "three-pages.pdf"
    source.write_bytes(make_pdf([[], [], []], image_only=True))
    preview = extract_pdf.extract_pdf_file(source, "Scan", dataclasses.replace(_LIMITS, pdf_preview=(1, 3)))
    assert [(section.page, section.blocks[0].text) for section in preview.sections] == [
        (1, "Recovered sentence on page 1."),
        (2, ""),
        (3, "Recovered sentence on page 3."),
    ]
    assert "Unreadable scan. Page 2." in preview.warnings
    assert any("2 of 3 scanned pages" in warning for warning in preview.warnings)


def test_preview_stops_after_its_remaining_ocr_budget_is_exhausted(
    tesseract: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = 0.0

    def render_slowly(_pdf: pdfium.PdfDocument, index: int) -> bytes:
        nonlocal clock
        assert index == 0
        clock = 7.0
        return b"Never passed to Tesseract."

    monkeypatch.setattr(pdf_ocr.time, "monotonic", lambda: clock)
    monkeypatch.setattr(pdf_ocr, "_image", render_slowly)
    failures: dict[int, DocumentExtractionError] = {}
    with pdfium.PdfDocument(make_pdf([[], []])) as pdf:
        assert (
            pdf_ocr.read_scanned_pages(tesseract, pdf, [0, 1], text_limit=1000, deadline=5.0, failures=failures) == {}
        )
    assert [(page, error.code) for page, error in failures.items()] == [(0, "ocr_timeout")]
