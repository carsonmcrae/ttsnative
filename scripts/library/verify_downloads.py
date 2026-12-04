# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check the real public download for every edition in the release catalog.
Scope: Release acceptance and pre-publication checks against the public catalog.
Does NOT belong: Unit tests with synthetic HTTP responses or downloading books in the app.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from ltts.errors import ConflictError
from ltts.library.book_download import download_book
from ltts.library.catalog import CatalogWork

CATALOG = (
    Path(__file__).resolve().parents[2] / "apps/server/src/ltts/library/catalog.json"
)


def main() -> int:
    records = json.loads(CATALOG.read_text(encoding="utf-8"))["works"]
    works = [CatalogWork.model_validate(record) for record in records]
    failures = 0
    for work in works:
        try:
            download_book(work.work_id, work.bytes, work.sha256, url=work.download_url)
        except ConflictError as error:
            failures += 1
            detail = error.__cause__ or error
            print(f"{work.work_id}: {detail}", file=sys.stderr)
    print(
        f"Verified {len(works) - failures}/{len(works)} public book downloads by byte size and SHA-256."
    )
    return int(failures != 0)


if __name__ == "__main__":
    sys.exit(main())
