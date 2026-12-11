# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Fetch optional book content from protected, versioned catalog sources.

Scope: Pinned GitHub sources, bounded response bytes, and catalog digest validation.
Does NOT belong: Catalog state, user consent, or storing the downloaded file.
"""

from __future__ import annotations

import hashlib

import httpx

from ltts.errors import ConflictError
from ltts.modelstore.store import default_client

# Match the catalog's pinned hashes against the EPUB blobs before changing this released tag.
_ORIGIN = "https://raw.githubusercontent.com/carsonmcrae/ttsnative/v2.3.0/apps/server/src/ltts/library/works/"
PINNED_BOOK_URL = (
    r"^https://raw\.githubusercontent\.com/carsonmcrae/ttsnative/v[0-9]+\.[0-9]+\.[0-9]+(?:-books\.[1-9][0-9]*)?/"
    r"apps/server/src/ltts/library/works/[a-z0-9][a-z0-9-]{2,79}\.epub$"
)


def verify_book(data: bytes | bytearray, size: int, sha256: str) -> bool:
    return len(data) == size and hashlib.sha256(data).hexdigest() == sha256


def download_book(work_id: str, size: int, sha256: str, *, url: str | None = None) -> bytes:
    data = bytearray()
    try:
        with default_client() as client, client.stream("GET", url or f"{_ORIGIN}{work_id}.epub") as response:
            response.raise_for_status()
            for chunk in response.iter_bytes(64 * 1024):
                if len(data) + len(chunk) > size:
                    raise ConflictError("The downloaded book is larger than expected.", code="book_checksum")
                data.extend(chunk)
    except httpx.HTTPError as exc:
        raise ConflictError(
            "Couldn't download this book from GitHub. Check the connection and try again.", code="book_download_failed"
        ) from exc
    if not verify_book(data, size, sha256):
        raise ConflictError("The downloaded book doesn't match the catalog.", code="book_checksum")
    return bytes(data)
