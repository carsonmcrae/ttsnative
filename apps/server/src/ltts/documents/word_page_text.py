# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Read ordinary, first-page, and even-page header/footer definitions from DOCX.

Scope: Internal section relationships, Word's inherited definitions, and existing text.
Does NOT belong: Rendering pages, computing page fields, or deciding what narration skips.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Literal, cast

from docx.document import Document
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml.ns import qn
from docx.oxml.table import CT_Tbl
from docx.oxml.text.hyperlink import CT_Hyperlink
from docx.oxml.text.paragraph import CT_P
from docx.oxml.text.run import CT_R
from docx.oxml.xmlchemy import BaseOxmlElement
from docx.parts.hdrftr import FooterPart, HeaderPart
from docx.parts.story import StoryPart
from docx.section import Section
from docx.table import Table
from docx.text.paragraph import Paragraph

PageTextKind = Literal["header", "footer"]
_REFERENCE = {"header": (RT.HEADER, HeaderPart), "footer": (RT.FOOTER, FooterPart)}
_VARIANTS = ("first", "default", "even")
_BLOCKS = frozenset(map(qn, ("w:p", "w:tbl")))
_INLINE = frozenset(map(qn, ("w:r", "w:hyperlink")))
_WRAPPERS = frozenset(map(qn, ("w:customXml", "w:fldSimple")))
_CONTROL = qn("w:sdt")
_CONTROL_CONTENT = qn("w:sdtContent")


@dataclass(frozen=True)
class _Story:
    part: StoryPart


def _story_children(element: BaseOxmlElement, wanted: frozenset[str]) -> Iterator[BaseOxmlElement]:
    for child in element:
        if child.tag in wanted:
            yield child
        elif child.tag == _CONTROL:
            for content in child.iterchildren(_CONTROL_CONTENT):
                yield from _story_children(content, wanted)
        elif child.tag in _WRAPPERS:
            yield from _story_children(child, wanted)


def _content(element: BaseOxmlElement, story: _Story) -> Iterator[Paragraph | Table]:
    for child in _story_children(element, _BLOCKS):
        if isinstance(child, CT_P):
            yield Paragraph(child, story)
        else:
            yield Table(cast(CT_Tbl, child), story)


def page_paragraph_text(paragraph: Paragraph) -> str:
    """Keep existing field results and content controls, with no field evaluation."""
    return "".join(
        child.text for child in _story_children(paragraph._p, _INLINE) if isinstance(child, (CT_Hyperlink, CT_R))
    )


def word_sections(document: Document) -> Iterator[tuple[Section | None, list[Paragraph | Table]]]:
    """Walk the body once, even when a source contains many Word sections."""
    body = iter(document.iter_inner_content())
    for section in document.sections:
        blocks: list[Paragraph | Table] = []
        for block in body:
            blocks.append(block)
            if isinstance(block, Paragraph) and block._p.xpath("./w:pPr/w:sectPr"):
                break
        yield section, blocks
    if remaining := list(body):
        yield None, remaining


class WordPageText:
    def __init__(self, document: Document):
        self._document = document
        self._even = document.settings.odd_and_even_pages_header_footer
        self._definitions: dict[tuple[PageTextKind, str], StoryPart] = {}
        self._emitted: set[tuple[PageTextKind, str]] = set()

    def blocks(self, section: Section, kind: PageTextKind) -> Iterator[Paragraph | Table]:
        """Include each active definition once at the first section that can use it."""
        relation_type, expected = _REFERENCE[kind]
        for ref in section._sectPr.xpath(f"./w:{kind}Reference"):
            variant = ref.get(qn("w:type"))
            relation = self._document.part.rels.get(ref.get(qn("r:id"), ""))
            if (
                variant in _VARIANTS
                and relation is not None
                and not relation.is_external
                and relation.reltype == relation_type
                and isinstance(part := relation.target_part, expected)
            ):
                self._definitions[kind, variant] = part
        for variant, active in zip(
            _VARIANTS, (section.different_first_page_header_footer, True, self._even), strict=True
        ):
            if not active or (part := self._definitions.get((kind, variant))) is None:
                continue
            key = (kind, str(part.partname))
            if key not in self._emitted:
                self._emitted.add(key)
                yield from _content(part.element, _Story(part))
