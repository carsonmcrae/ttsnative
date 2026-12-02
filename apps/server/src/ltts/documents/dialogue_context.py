# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Ground automatic speaker attribution in a paragraph or an established two-person exchange.

Scope: Standalone action beats and conservative contextual resolution of quoted turns.
Does NOT belong: Discovering quotation delimiters, persisting a cast or inferring gender from names.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from itertools import groupby, pairwise

from ltts.documents.dialogue_grammar import ActionCue, action_beats, alias_key
from ltts.documents.quotation_spans import Span

_CONTEXT_PRONOUNS = frozenset({"he", "she"})
_ENDING = (".", "!", "?", "…")
_MAX_ANCHOR_DISTANCE = 3


def action_context(
    spans: Iterable[Span], aliases: Mapping[str, str], pronoun_tags: set[int]
) -> dict[int, tuple[ActionCue, ...]]:
    """Connect complete actions to the only neighboring quote in this paragraph.

    An action between independent quotes, or conflicting nearby actions, supplies no automatic owner.
    """
    groups = [(quote, tuple(parts)) for quote, parts in groupby(spans, key=lambda part: part.quote)]
    actions: defaultdict[int, list[ActionCue]] = defaultdict(list)
    ambiguous: set[int] = set()
    for position, (quote, parts) in enumerate(groups):
        if quote is not None:
            continue
        cues = tuple(cue for part in parts for cue in action_beats(part.text, aliases))
        if not cues:
            continue
        left = groups[position - 1] if position else (None, ())
        right = groups[position + 1] if position + 1 < len(groups) else (None, ())
        neighbors = tuple(
            number for number, quoted in (left, right)
            if number is not None and quoted[-1].closed
            and (number in pronoun_tags or quoted[-1].text.endswith(_ENDING))
        )  # fmt: skip
        if len(neighbors) == 1:
            actions[neighbors[0]].extend(cues)
        else:
            ambiguous.update(neighbors)
    return {number: tuple(actions[number]) if number not in ambiguous else () for number in actions.keys() | ambiguous}


@dataclass(frozen=True, slots=True)
class Turn:
    """One paragraph that can represent a single turn in an exchange."""

    speaker: str | None
    pronoun: str | None
    reflexives: tuple[str, ...]


def _anchors(turns: Sequence[Turn]) -> tuple[dict[int, str], dict[str, str]]:
    named = {index: alias_key(turn.speaker) for index, turn in enumerate(turns) if turn.speaker is not None}
    labels = {alias_key(turn.speaker): turn.speaker for turn in turns if turn.speaker is not None}
    return named, labels


def _alternating(named: dict[int, str], participants: set[str]) -> dict[int, str]:
    """Require a demonstrated speaker change and parity agreement across all secure anchors."""
    if len(participants) != 2 or not any(right == left + 1 for left, right in pairwise(named)):
        return {}
    first, speaker = next(iter(named.items()))
    other = next(iter(participants - {speaker}))
    expected = {first % 2: speaker, 1 - first % 2: other}
    return expected if all(expected[index % 2] == label for index, label in named.items()) else {}


def _bounded_turns(named: dict[int, str]) -> set[int]:
    return {
        missing for left, right in pairwise(named) if right - left <= _MAX_ANCHOR_DISTANCE
        for missing in range(left + 1, right)
    }  # fmt: skip


def _pronoun_links(
    turns: Sequence[Turn], named: dict[int, str], expected: dict[int, str], bounded: set[int]
) -> defaultdict[str, set[str]]:
    linked: defaultdict[str, set[str]] = defaultdict(set)
    for index, speaker in named.items():
        for pronoun in turns[index].reflexives:
            linked[pronoun].add(speaker)
    observed = dict(linked)
    for left in bounded:
        if left + 1 not in bounded:
            continue
        pair = (turns[left].pronoun or "", turns[left + 1].pronoun or "")
        owners = (expected[left % 2], expected[1 - left % 2])
        proposed = tuple(zip(pair, owners, strict=True))
        if set(pair) == _CONTEXT_PRONOUNS and all(observed.get(p, {name}) == {name} for p, name in proposed):
            for pronoun, speaker in proposed:
                linked[pronoun].add(speaker)
    return linked


def infer_speakers(turns: Sequence[Turn]) -> dict[int, str]:
    """Resolve short, bracketed gaps in a consistent exchange between two grounded actors.

    Names supply no pronoun labels. A reflexive action or a complementary tagged pair within the
    grounded exchange may supply a link. Unmatched, conflicting, and neutral pronouns stay open.
    """
    named, labels = _anchors(turns)
    expected = _alternating(named, set(labels))
    if not expected:
        return {}
    bounded = _bounded_turns(named)
    linked = _pronoun_links(turns, named, expected, bounded)
    inferred: dict[int, str] = {}
    for index in bounded:
        speaker = expected[index % 2]
        pronoun = turns[index].pronoun
        if pronoun is None:
            if index - 1 in named and index + 1 in named:
                inferred[index] = labels[speaker]
        elif pronoun in _CONTEXT_PRONOUNS and linked[pronoun] == {speaker}:
            inferred[index] = labels[speaker]
    return inferred
