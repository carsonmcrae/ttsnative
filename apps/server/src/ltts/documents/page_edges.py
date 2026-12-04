# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Identify isolated PDF lines in measured top and bottom margins.

Scope: Page-relative bounds, geometric isolation, and a conservative set of candidate lines.
Does NOT belong: Matching across pages, changing extraction order, or updating narration.
"""

from collections.abc import Callable, Mapping, Sequence

from ltts.documents.cleanup import running_key
from ltts.documents.page_notes import LineBox
from ltts.documents.structures import Furniture, PageEdge

MAX_PHRASE_LENGTH = 160
_MARGIN_SHARE = 0.12
_MAX_PER_EDGE = 2


def margin_lines(
    lines: Sequence[str], boxes: Sequence[LineBox | None], bounds: tuple[float, float] | None
) -> dict[int, PageEdge]:
    """Find short, separately positioned lines, even outside normal PDF text stream order."""
    if bounds is None:
        return {}
    bottom, top = bounds
    margin = (top - bottom) * _MARGIN_SHARE
    upper, lower = top - margin, bottom + margin
    measured = [(index, box) for index, box in enumerate(boxes) if box is not None]
    body = [box for _, box in measured if box.bottom < upper and box.top > lower]
    if margin <= 0 or not body:
        return {}

    body_top, body_bottom = max(box.top for box in body), min(box.bottom for box in body)
    headers: list[tuple[float, int]] = []
    footers: list[tuple[float, int]] = []
    for index, box in measured:
        if len(lines[index]) > MAX_PHRASE_LENGTH:
            continue
        if upper <= box.bottom <= box.top <= top and box.bottom - body_top >= box.size:
            headers.append((-box.top, index))
        elif bottom <= box.bottom <= box.top <= lower and body_bottom - box.top >= box.size:
            footers.append((box.bottom, index))
    result: dict[int, PageEdge] = dict.fromkeys((index for _, index in sorted(headers)[:_MAX_PER_EDGE]), "header")
    result.update((index, "footer") for _, index in sorted(footers)[:_MAX_PER_EDGE])
    return result


def without_titles(
    pages: Sequence[Sequence[str]], edges: list[dict[int, PageEdge]], titles: Sequence[str]
) -> list[dict[int, PageEdge]]:
    """When a heading could not be located reliably, keep its title out of phrase matching."""
    keys = {running_key(title) for title in titles}
    return [
        {index: side for index, side in eligible.items() if running_key(lines[index]) not in keys}
        for lines, eligible in zip(pages, edges, strict=True)
    ]


def prose_margin_lines(
    pages: Sequence[Sequence[str]],
    boxes: Sequence[Sequence[LineBox | None]],
    bounds: Sequence[tuple[float, float] | None],
    furniture: Sequence[Mapping[int, Furniture]],
    titles: Sequence[str],
) -> list[dict[int, PageEdge]]:
    """A sparse page's footnotes must not establish body bounds and turn its prose into margins."""
    edges = [
        margin_lines(lines, [None if index in known else box for index, box in enumerate(measured)], bounds_at)
        for lines, measured, bounds_at, known in zip(pages, boxes, bounds, furniture, strict=True)
    ]
    return without_titles(pages, edges, titles)


def stream_edges(
    pages: Sequence[Sequence[str]], finds: Sequence[Mapping[int, Furniture]], edges: Sequence[Mapping[int, PageEdge]]
) -> dict[int, PageEdge]:
    """Convert physical page positions to indexes in the retained paragraph line stream."""
    result: dict[int, PageEdge] = {}
    position = 0
    for lines, found, eligible in zip(pages, finds, edges, strict=True):
        for index in range(len(lines)):
            if index not in found:
                if index in eligible:
                    result[position] = eligible[index]
                position += 1
    return result


def outlined_positions(
    pages: list[list[str]],
    edges: list[dict[int, PageEdge]],
    outline: list[tuple[int, str]],
    heading_span: Callable[[list[str], str], tuple[int, int] | None],
) -> set[tuple[int, int]] | None:
    """Protect the actual heading rather than every matching running title when it is locatable."""
    body = [[line if pos not in side else "" for pos, line in enumerate(lines)]
            for lines, side in zip(pages, edges, strict=True)]  # fmt: skip
    result: set[tuple[int, int]] = set()
    for page, title in outline:
        part = next(((at, span) for at in range(page, min(page + 2, len(pages)))
                     if (span := heading_span(body[at], title)) is not None), None)  # fmt: skip
        if part is None:
            return None
        at, (first, last) = part
        result.update((at, pos) for pos in range(first, last + 1))
    return result
