# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Put eBible.org's World English Bible Updated read-aloud chapters into EPUB pages.

Scope: Reads the publisher's pinned chapter archive in canonical order and gives each chapter a
readable navigation title. The Scripture text and punctuation are preserved as supplied.
Does NOT belong: Catalog metadata, rights verification, or downloading the source.
"""

from __future__ import annotations

import io
import re
import zipfile

from epub_rewrite import XHTML, Chapter, xml_text

_SOURCE_CHAPTER = re.compile(r"engwebu_(\d{3})_([A-Z0-9]{3})_(\d+)_read\.txt")
_BOOK_NAMES = {
    "GEN": "Genesis", "EXO": "Exodus", "LEV": "Leviticus", "NUM": "Numbers", "DEU": "Deuteronomy",
    "JOS": "Joshua", "JDG": "Judges", "RUT": "Ruth", "1SA": "1 Samuel", "2SA": "2 Samuel",
    "1KI": "1 Kings", "2KI": "2 Kings", "1CH": "1 Chronicles", "2CH": "2 Chronicles", "EZR": "Ezra",
    "NEH": "Nehemiah", "EST": "Esther", "JOB": "Job", "PSA": "Psalm", "PRO": "Proverbs",
    "ECC": "Ecclesiastes", "SNG": "Song of Solomon", "ISA": "Isaiah", "JER": "Jeremiah", "LAM": "Lamentations",
    "EZK": "Ezekiel", "DAN": "Daniel", "HOS": "Hosea", "JOL": "Joel", "AMO": "Amos", "OBA": "Obadiah",
    "JON": "Jonah", "MIC": "Micah", "NAM": "Nahum", "HAB": "Habakkuk", "ZEP": "Zephaniah", "HAG": "Haggai",
    "ZEC": "Zechariah", "MAL": "Malachi", "TOB": "Tobit", "JDT": "Judith", "ESG": "Greek Esther",
    "WIS": "Wisdom", "SIR": "Sirach", "BAR": "Baruch", "1MA": "1 Maccabees", "2MA": "2 Maccabees",
    "1ES": "1 Esdras", "MAN": "Prayer of Manasses", "PS2": "Psalm 151", "3MA": "3 Maccabees", "2ES": "2 Esdras",
    "4MA": "4 Maccabees", "DAG": "Daniel with Greek Portions", "MAT": "Matthew", "MRK": "Mark", "LUK": "Luke",
    "JHN": "John", "ACT": "Acts", "ROM": "Romans", "1CO": "1 Corinthians", "2CO": "2 Corinthians",
    "GAL": "Galatians", "EPH": "Ephesians", "PHP": "Philippians", "COL": "Colossians", "1TH": "1 Thessalonians",
    "2TH": "2 Thessalonians", "1TI": "1 Timothy", "2TI": "2 Timothy", "TIT": "Titus", "PHM": "Philemon",
    "HEB": "Hebrews", "JAS": "James", "1PE": "1 Peter", "2PE": "2 Peter", "1JN": "1 John", "2JN": "2 John",
    "3JN": "3 John", "JUD": "Jude", "REV": "Revelation",
}  # fmt: skip


def _page(code: str, number: int, raw: bytes) -> Chapter:
    _, heading, *verses = raw.decode("utf-8-sig").splitlines()
    if heading != f"Chapter {number}." or not verses:
        raise ValueError(f"Unexpected chapter body for {code} {number}")
    title = _BOOK_NAMES[code] if code == "PS2" else f"{_BOOK_NAMES[code]} {number}"
    # Source lines divide verses. Preserve cross-verse sentences when the extractor segments the text.
    scripture = " ".join(verse.strip() for verse in verses)
    page = (
        '<?xml version="1.0" encoding="utf-8"?>\n'
        f'<html xmlns="{XHTML}" xml:lang="en-US" lang="en-US"><head><title>{xml_text(title)}</title></head>'
        f"<body><h1>{xml_text(title)}</h1><p>{xml_text(scripture)}</p></body></html>\n"
    )
    return Chapter(stem=f"{code.lower()}-{number}", title=title, xml=page.encode("utf-8"))


def bible_chapters(raw: bytes) -> list[Chapter]:
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        sources = []
        for name in archive.namelist():
            match = _SOURCE_CHAPTER.fullmatch(name)
            if match and match[2] != "000":  # The publisher's introductory note, separate from Scripture.
                sources.append((int(match[1]), int(match[3]), match[2], name))
        if {code for _, _, code, _ in sources} != set(_BOOK_NAMES):
            raise ValueError("The archive does not contain the expected World English Bible books")
        return [_page(code, number, archive.read(name)) for _, number, code, name in sorted(sources)]
