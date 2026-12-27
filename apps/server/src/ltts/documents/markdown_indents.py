# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Preserve Writing Desk paragraph indents when CommonMark trims leading whitespace.

Scope: Recover authored em spaces on parsed paragraphs before inline parsing. The original
source, code blocks, and CommonMark's ASCII indentation rules remain intact.
Does NOT belong: Persistence or indentation in other document formats.
"""

import re
from itertools import pairwise

from markdown_it import MarkdownIt
from markdown_it.rules_core import StateCore

INDENT_SPACE = "\u2003"
_MARKER = r">|(?:[-+*]|\d{1,9}[.)])(?=[ \t])"
_PREFIX = re.compile(rf"[ \t]*(?:(?:{_MARKER})[ \t]*)*")


def _preserve_indents(state: StateCore) -> None:
    if INDENT_SPACE not in state.src:
        return
    lines = state.src.split("\n")
    for opening, inline in pairwise(state.tokens):
        if opening.type == "paragraph_open" and inline.type == "inline" and inline.map and inline.content:
            line = lines[inline.map[0]]
            source = _PREFIX.sub("", line, count=1)
            count = len(source) - len(source.lstrip(INDENT_SPACE))
            if count:
                inline.content = INDENT_SPACE * count + inline.content.lstrip(INDENT_SPACE)


def preserve_indents(parser: MarkdownIt) -> MarkdownIt:
    parser.core.ruler.before("inline", "authored_paragraph_indent", _preserve_indents)
    return parser
