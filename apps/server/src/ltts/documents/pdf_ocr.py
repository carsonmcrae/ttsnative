# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read scanned PDF pages with an optional local Tesseract installation.

Scope: Find the installed executable, render bounded grayscale images with PDFium, and recognize
text with fixed arguments, a time budget and no temporary image files.
Does NOT belong: Deciding which pages need OCR or reconstructing the document's layout.
"""

from __future__ import annotations

import math
import os
import re
import shutil
import subprocess
import time
from collections.abc import Sequence
from pathlib import Path

import pypdfium2 as pdfium

from ltts.documents.normalize import clean_inline
from ltts.errors import DocumentExtractionError

MAX_OCR_PAGES = 20
MAX_IMAGE_SIDE = 2400
_PREFERRED_SCALE = 3
_OCR_SECONDS = 45
_PAGE_SECONDS = 10
_LANGUAGES = re.compile(r"\w+(?:\+\w+)*", re.ASCII)


def find_tesseract() -> Path | None:
    """Discover the user's Tesseract, following the same setup pattern as optional ffmpeg."""
    executable = "tesseract.exe" if os.name == "nt" else "tesseract"
    found = os.environ.get("LTTS_TESSERACT") or shutil.which(executable)
    if found is None:
        return None
    path = Path(found)
    # An absolute path with the expected name avoids current-directory programs and Windows scripts.
    if path.is_absolute() and path.name.lower() == executable and path.is_file():
        return path
    return None


def _image(pdf: pdfium.PdfDocument, index: int) -> bytes:
    page = pdf[index]
    try:
        longest_side = max(page.get_size())
        if not math.isfinite(longest_side) or longest_side <= 0:
            raise DocumentExtractionError("A scanned page has an invalid size.", code="corrupt_document")
        scale = min(_PREFERRED_SCALE, MAX_IMAGE_SIDE / longest_side)
        try:
            bitmap = page.render(scale=scale, grayscale=True, may_draw_forms=False)
        except pdfium.PdfiumError as exc:
            raise DocumentExtractionError("A scanned page could not be rendered.", code="ocr_failed") from exc
        try:
            header = f"P5\n{bitmap.width} {bitmap.height}\n255\n".encode("ascii")
            return header + bytes(bitmap.to_numpy().tobytes())
        finally:
            bitmap.close()
    finally:
        page.close()


def _read(executable: Path, image: bytes, language: str, timeout: float) -> list[str]:
    try:
        # The installed path is checked, the language is validated, and page bytes go to stdin.
        result = subprocess.run(  # noqa: S603
            [str(executable), "stdin", "stdout", "-l", language],
            input=image,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=timeout,
            env={**os.environ, "OMP_THREAD_LIMIT": "1"},
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            check=True,
        )
    except subprocess.TimeoutExpired as exc:
        raise DocumentExtractionError(
            "Reading scanned pages took too long. Try a PDF with fewer scanned pages.",
            code="ocr_timeout",
        ) from exc
    except (OSError, subprocess.CalledProcessError) as exc:
        raise DocumentExtractionError(
            "Tesseract could not read the scanned pages. Check that it can run and has the selected language data.",
            code="ocr_failed",
        ) from exc
    return [line for raw in result.stdout.decode("utf-8", errors="replace").splitlines() if (line := clean_inline(raw))]


def _budget_expired() -> DocumentExtractionError:
    return DocumentExtractionError(
        "Reading scanned pages took too long. Try a PDF with fewer scanned pages.", code="ocr_timeout"
    )


def _recognize_page(executable: Path, pdf: pdfium.PdfDocument, index: int, language: str, stop_at: float) -> list[str]:
    if stop_at <= time.monotonic():
        raise _budget_expired()
    image = _image(pdf, index)
    remaining = stop_at - time.monotonic()
    if remaining <= 0:
        raise _budget_expired()
    return _read(executable, image, language, min(remaining, _PAGE_SECONDS))


def _recognition_language() -> str:
    language = os.environ.get("LTTS_OCR_LANGUAGE", "eng")
    if not _LANGUAGES.fullmatch(language):
        raise DocumentExtractionError(
            "LTTS_OCR_LANGUAGE must name installed Tesseract languages, such as eng or eng+spa.",
            code="ocr_failed",
        )
    return language


def read_scanned_pages(
    executable: Path,
    pdf: pdfium.PdfDocument,
    indices: Sequence[int],
    *,
    text_limit: int,
    deadline: float | None,
    failures: dict[int, DocumentExtractionError] | None = None,
) -> dict[int, list[str]]:
    if len(indices) > MAX_OCR_PAGES:
        raise DocumentExtractionError(
            f"At most {MAX_OCR_PAGES} scanned pages can be read per upload. Choose Review a scanned PDF in the Library "
            "to select pages on the computer running TTSNative, or split the PDF and try again.",
            code="ocr_page_limit",
        )
    language = _recognition_language()
    stop_at = min(deadline or math.inf, time.monotonic() + _OCR_SECONDS)
    pages: dict[int, list[str]] = {}
    total = 0
    for index in indices:
        try:
            lines = _recognize_page(executable, pdf, index, language, stop_at)
        except DocumentExtractionError as exc:
            if failures is None:
                raise
            failures[index] = exc
            if stop_at <= time.monotonic():
                break
            continue
        total += sum(map(len, lines))
        if total > text_limit:
            raise DocumentExtractionError("This PDF contains more text than the configured limit.", code="text_limit")
        if any(char.isalnum() for line in lines for char in line):
            pages[index] = lines
    return pages
