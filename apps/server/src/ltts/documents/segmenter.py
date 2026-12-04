# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Split extracted text into speech segments with stable, deterministic boundaries.

Scope: Rule-based sentence splitting (abbreviations, initials, decimals, closing quotes), splitting
of over-long sentences at clause punctuation then whitespace, and tagging each segment with the
boundary that follows it (sentence / line / paragraph / section) so synthesis can add natural pauses;
blocks that a line break joins (verse) share one paragraph.
The same input always yields the same segments, which keeps audio cache keys stable.
Does NOT belong: Speech rewriting (``normalize.speech_text``) or engine phoneme limits.
"""

from __future__ import annotations

import re

from ltts.documents.emphasis import locate_emphasis
from ltts.documents.normalize import DIRECTIONAL_CLOSERS, SENTENCE_CLOSERS, SENTENCE_ENDS
from ltts.documents.structures import Block, Boundary, Extraction, SectionInfo, Segment

SEGMENTER_VERSION = 1
MAX_SEGMENT_CHARS = 360
_ABBREVIATIONS = {
    "mr", "mrs", "ms", "dr", "prof", "sr", "jr", "st", "vs", "etc", "e.g", "i.e", "inc", "ltd", "co",
    "no", "fig", "vol", "ch", "approx", "dept", "est", "gen", "gov", "lt", "col", "capt", "sgt",
    "mt", "ft", "rev", "u.s", "u.k", "a.m", "p.m", "jan", "feb", "mar", "apr", "jun", "jul", "aug",
    "sep", "sept", "oct", "nov", "dec",
}  # fmt: skip
# Speech marks (``speech_marks.py``) are private-use characters; they sit beside punctuation like quotes.
FIRST_MARK, MAX_MARKS = 0xF0000, 5_000  # supplementary private use: not in real text
PAUSE_MARK = chr(0x100000)  # ends its sentence
_MARK_CHARS = f"{PAUSE_MARK}{chr(FIRST_MARK)}-{chr(FIRST_MARK + MAX_MARKS - 1)}"
# A run of sentence punctuation is only tried from its first character: a match can never start inside
# the run, and trying each later position would make a long run ("!!!!…") cost quadratic time.
_ENDS = re.escape(SENTENCE_ENDS)
_CLOSE = re.escape(SENTENCE_CLOSERS) + _MARK_CHARS
_DIRECTIONAL = re.escape(DIRECTIONAL_CLOSERS)
# A directional closer also belongs to the quotation when the typesetter put a space inside it.
_CANDIDATE = re.compile(rf"(?<![{_ENDS}])[{_ENDS}]+[{_CLOSE}]*\s+(?:[{_DIRECTIONAL}][{_CLOSE}]*(?:\s+|$))?")
_CLAUSE = re.compile(r"(?<=[;:,—])\s+")
_NON_SPACE = re.compile(r"\S")


def _is_word_char(char: str) -> bool:
    """Letters, digits and the underscore (the regex word class), plus the full stop inside "e.g"."""
    return char.isalnum() or char in "_."


def _word_before_full_stop(text: str, end: int) -> str | None:
    """The word that ends in a full stop just before ``end`` (trailing whitespace skipped), without the stop.

    Walks back from ``end`` instead of searching the whole text before it, so each call costs the length
    of that word: the same answer as searching ``text[:end].rstrip()`` for a word-and-dot run before a
    final full stop, without the quadratic backtracking such a search has on long runs.
    """
    stop = end
    while stop > 0 and text[stop - 1].isspace():
        stop -= 1
    if stop == 0 or text[stop - 1] != ".":
        return None
    start = stop - 1
    while start > 0 and _is_word_char(text[start - 1]):
        start -= 1
    return text[start : stop - 1] or None


def _is_false_break(text: str, end: int) -> bool:
    """True when the punctuation before ``end`` does not end a sentence."""
    following = _NON_SPACE.search(text, end)
    if following and following.group().islower():  # '"Really?" she asked.' / 'wait... then left'
        return True
    word = _word_before_full_stop(text, end)
    if word is None:
        return False
    word = word.lower()
    return word in _ABBREVIATIONS or bool(re.fullmatch(r"[a-z]", word))  # initials like "J. K. Rowling"


def split_sentences(paragraph: str) -> list[str]:
    if PAUSE_MARK not in paragraph:
        return _split_plain(paragraph)
    # A speech-mark pause ends its sentence; the mark stays at the end of it for the annotations.
    pieces = paragraph.split(PAUSE_MARK)
    sentences: list[str] = []
    for position, piece in enumerate(pieces):
        found = _split_plain(piece)
        if position < len(pieces) - 1:
            if found:
                found[-1] += PAUSE_MARK
            elif sentences:
                sentences[-1] += PAUSE_MARK
        sentences += found
    # A mark left on its own (after a full stop) belongs to the sentence before it.
    merged: list[str] = []
    for sentence in sentences:
        if merged and all(char.isspace() or char == PAUSE_MARK or ord(char) >= FIRST_MARK for char in sentence):
            merged[-1] += sentence.strip()
        else:
            merged.append(sentence)
    return merged


def _split_plain(paragraph: str) -> list[str]:
    sentences: list[str] = []
    start = 0
    for match in _CANDIDATE.finditer(paragraph):
        if _is_false_break(paragraph, match.end()):
            continue
        # Never empty: the slice always contains the matched punctuation.
        sentences.append(paragraph[start : match.end()].strip())
        start = match.end()
    tail = paragraph[start:].strip()
    if tail:
        sentences.append(tail)
    return sentences


def _hard_wrap(clause: str, limit: int) -> tuple[list[str], str]:
    """Cut a clause longer than ``limit`` at the last space before the limit (or at the limit itself).

    Returns the full pieces and the remainder, which is at most ``limit`` characters long.
    """
    pieces: list[str] = []
    rest = clause
    while len(rest) > limit:
        cut = rest.rfind(" ", 0, limit)
        cut = cut if cut > limit // 3 else limit
        pieces.append(rest[:cut].strip())
        rest = rest[cut:].strip()
    return pieces, rest


def _split_long(sentence: str, limit: int = MAX_SEGMENT_CHARS) -> list[str]:
    """Split an over-long sentence at clause punctuation, packing clauses up to ``limit`` characters."""
    if len(sentence) <= limit:
        return [sentence]
    pieces: list[str] = []
    current = ""
    for clause in _CLAUSE.split(sentence):
        candidate = f"{current} {clause}".strip()
        if len(candidate) <= limit:
            current = candidate
            continue
        if current:
            pieces.append(current)
        wrapped, current = _hard_wrap(clause, limit)
        pieces.extend(wrapped)
    if current:
        pieces.append(current)
    return pieces


def _block_segments(
    block: Block, section_index: int, paragraph_index: int, first_index: int, last_boundary: Boundary
) -> list[Segment]:
    """One block's segments: sentence pauses inside it, then ``last_boundary`` after its last part."""
    pieces = [block.text] if block.kind == "heading" else split_sentences(block.text)
    parts = [part for sentence in pieces for part in _split_long(sentence)]
    segments = [
        Segment(
            first_index + i,
            section_index,
            paragraph_index,
            block.kind,
            last_boundary if i == len(parts) - 1 else "sentence",
            text,
            block.furniture,
            page_edge=block.page_edge,
        )
        for i, text in enumerate(parts)
    ]
    locate_emphasis(block.text, segments, block.emphasis)
    return segments


def _renumber_sections(segments: list[Segment], sections: list[SectionInfo]) -> None:
    """Point each segment at its section's position in ``sections``, so empty sections never leave gaps."""
    remap = {info.start_segment: info.index for info in sections}
    current = 0
    for seg in segments:
        current = remap.get(seg.index, current)
        seg.section_index = current


def _block_end(block: Block, *, final: bool) -> Boundary:
    """The pause after a block: a section's last block ends the section, and a line break inside a
    paragraph (verse) gets a shorter pause than the end of the paragraph."""
    if final:
        return "section"
    return "line" if block.line_break else "paragraph"


def segment_extraction(extraction: Extraction) -> tuple[list[Segment], list[SectionInfo]]:
    segments: list[Segment] = []
    sections: list[SectionInfo] = []
    paragraph_index = 0
    for section_index, section in enumerate(extraction.sections):
        start = len(segments)
        for block_number, block in enumerate(section.blocks):
            last = _block_end(block, final=block_number == len(section.blocks) - 1)
            new = _block_segments(block, section_index, paragraph_index, len(segments), last)
            if new and (not segments or segments[-1].paragraph_index != paragraph_index):
                new[0].indentation = block.indentation
            segments += new
            if last != "line":  # after a line break the reader shows the next block in the same paragraph
                paragraph_index += 1
        if len(segments) > start:
            sections.append(SectionInfo(len(sections), section.title, start, len(segments) - start, section.page))
    _renumber_sections(segments, sections)
    return segments, sections
