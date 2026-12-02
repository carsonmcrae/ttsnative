# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Reproduce all five December issue #116 dialogue retests with original fixture prose.

Scope: Quote-level speaker attribution, source offsets, and separation of narrator text. The adjacent
examples test other manuscripts and intentionally unresolved dialogue.
Does NOT belong: Private manuscript text or tests for choosing and saving manual corrections.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import NamedTuple

import pytest
from fastapi.testclient import TestClient

from ltts.container import Services
from ltts.documents.delivery import Line, Sentence, analyse
from ltts.documents.segmenter import split_sentences


class Paragraph(NamedTuple):
    source: str
    speakers: tuple[str | None, ...] = ()
    kind: str = "paragraph"
    section: int = 0


@dataclass(frozen=True)
class Score:
    quotes: int
    narrator_ranges: int
    wrong_quotes: tuple[str, ...]
    wrong_narrator_ranges: tuple[str, ...]


MIRA = "Mira"
LEON = "Leon"
ALIASES = {
    "North Duchess": MIRA,
    "Prince Leon": LEON,
    "Lake Prince": LEON,
    "High Lake Prince": LEON,
}
# The exact form, identifier slot, ordering, and quote punctuation in each of the 38 rows.
VERB_ROWS = (
    ("says", MIRA, ","), ("asks", "Prince Leon", "?"), ("whispers", "the North Duchess", ","),
    ("shouts", "the Lake Prince", "!"), ("yells", MIRA, "!"), ("screams", "the North Duchess", "!"),
    ("roars", "the High Lake Prince", "!"), ("snaps", LEON, ","), ("murmurs", MIRA, ","),
    ("mutters", "Prince Leon", ","), ("mumbles", MIRA, ","), ("sighs", "the North Duchess", ","),
    ("breathes", MIRA, ","), ("replies", LEON, ","), ("answers", "the Lake Prince", ","),
    ("explains", "Prince Leon", ","), ("continues", MIRA, ","), ("adds", "the North Duchess", ","),
    ("remarks", LEON, ","), ("exclaims", MIRA, "!"), ("cries", "the North Duchess", "!"),
    ("laughs", "Prince Leon", ","), ("inquires", "the Lake Prince", "?"), ("wonders", MIRA, "?"),
    ("demands", "the High Lake Prince", ","), ("calls", LEON, "!"), ("hisses", "the North Duchess", ","),
    ("promises", "Prince Leon", ","), ("admits", MIRA, ","), ("insists", "the Lake Prince", ","),
    ("agrees", LEON, ","), ("warns", "the High Lake Prince", ","), ("growls", LEON, ","),
    ("snarls", "the Lake Prince", ","), ("purrs", MIRA, ","), ("commands", "the High Lake Prince", ","),
    ("declares", "the North Duchess", ","), ("states", "Prince Leon", ","),
)  # fmt: skip
TITLE_ROWS = (MIRA, "the North Duchess", LEON, "Prince Leon", "the Lake Prince", "the High Lake Prince")


def owner(subject: str) -> str:
    short = subject.removeprefix("the ")
    return ALIASES.get(short, short)


def initial_upper(text: str) -> str:
    return text[0].upper() + text[1:]


PRESENT_TENSE = tuple(
    Paragraph(f"“The lantern is out{punctuation}” {subject} {verb}.", (owner(subject),))
    for verb, subject, punctuation in VERB_ROWS
)
NAMES_AND_TITLES = (
    *(Paragraph(f"“The ferry is late,” {subject} says.", (owner(subject),)) for subject in TITLE_ROWS),
    *(Paragraph(f"{initial_upper(subject)} says, “The ferry is late.”", (owner(subject),)) for subject in TITLE_ROWS),
)
PRONOUNS = (
    Paragraph("“Who left the door open?” Mira asks.", (MIRA,)),
    Paragraph("“The caretaker left this morning,” Prince Leon replies.", (LEON,)),
    Paragraph("“Where did she go?” she asks.", (MIRA,)),
    Paragraph("“Across the river,” he answers.", (LEON,)),
    Paragraph("“The tide has turned,” the North Duchess whispers.", (MIRA,)),
    Paragraph("“The bridge will be ready soon,” the Lake Prince explains.", (LEON,)),
    Paragraph("“I need a boat now,” she demands.", (MIRA,)),
    Paragraph("“It’s too dangerous,” he warns.", (LEON,)),
    Paragraph("“I’ll take my chances,” Mira snaps.", (MIRA,)),
    Paragraph("“Stay behind me,” Leon growls.", (LEON,)),
)
ACTIONS = (
    Paragraph("Mira folds her arms against the cold. “Was that the last ferry?”", (MIRA,)),
    Paragraph("Prince Leon approaches the landing. “There is one more.”", (LEON,)),
    Paragraph("The North Duchess lifts her chin. “Let’s wait by the jetty.”", (MIRA,)),
    Paragraph("The Lake Prince turns toward her. “The pier is closed.”", (LEON,)),
    Paragraph("Mira shakes her head. “They haven’t taken down the sign.”", (MIRA,)),
    Paragraph("Leon clenches his fists. “The sign has been there for years.”", (LEON,)),
    Paragraph("“Then we should ask the guard.” The North Duchess steps closer.", (MIRA,)),
    Paragraph("“The guard went home.” The High Lake Prince holds her gaze.", (LEON,)),
)
MIXED = (
    Paragraph("Mira studies the Lake Prince as he draws near. The wind catches her cloak."),
    Paragraph("“Is the way clear?” Mira asks, keeping one hand on the rail.", (MIRA,)),
    Paragraph("Prince Leon studies the far bank. “The path looks clear.”", (LEON,)),
    Paragraph("“Wait,” the North Duchess whispers, “there’s a light among the trees.”", (MIRA, MIRA)),
    Paragraph("“Could that be a lantern?” Leon asks.", (LEON,)),
    Paragraph("“It’s moving.”", (MIRA,)),
    Paragraph("The High Lake Prince narrows his eyes. “Could it be the caretaker?”", (LEON,)),
    Paragraph("Mira draws a slow breath. “It’s too far away.”", (MIRA,)),
    Paragraph("“Stay where you are,” he murmurs.", (LEON,)),
    Paragraph("“I can see better from the roof,” she replies.", (MIRA,)),
    Paragraph("Leon steps closer, keeping his eyes on the water. “Hold the ladder.”", (LEON,)),
)

# This corpus was authored separately from the source report. Do not derive outcomes from the parser.
ADJACENT_CASES = (
    pytest.param((
        Paragraph("Engineer Solène adjusts her goggles. «The kiln is ready.»", ("Solène",)),
        Paragraph("‘There’s a crack in the glass.’ Raúl turns toward the furnace.", ("Raúl",)),
        Paragraph("“Cover the tray,” Solène says, “before we open the kiln.”", ("Solène", "Solène")),
    ), {"Engineer Solène": "Solène"}, 4, id="localized-quotes-and-alias"),
    pytest.param((
        Paragraph("Anika says, “Keep the masks on.”", ("Anika",)),
        Paragraph("“Wait. The dial is climbing!” Pavel shouts.", ("Pavel",)),
        Paragraph("“Then back away.”", ("Anika",)),
        Paragraph("Pavel asks, “Is the exit clear?”", ("Pavel",)),
    ), {}, 4, id="bounded-untagged-turn-and-multi-sentence-quote"),
    pytest.param((
        Paragraph("“Try another wire,” Jun says.", ("Jun",)),
        Paragraph("“Which one?” Nat asks.", ("Nat",)),
        Paragraph("“The yellow one,” Ren replies.", ("Ren",)),
        Paragraph("“I only see blue wire.”", (None,)),
    ), {}, 4, id="three-speaker-scene"),
    pytest.param((
        Paragraph("Jun calls the upper passage “the cold stair.”", (None,)),
        Paragraph("The sign reads “PUMP ROOM”.", (None,)),
        Paragraph("Jun and Nat check the breaker. “There is no power.”", (None,)),
        Paragraph("Nat draws back. “Shut the door.” Jun raises a hand.", (None,)),
        Paragraph("“I already did,” they answer.", (None,)),
    ), {}, 5, id="mentions-and-competing-actors"),
    pytest.param((
        Paragraph("Jules asks, “Is the wind rising?”", ("Jules",)),
        Paragraph("“I think so,” Priya answers.", ("Priya",)),
        Paragraph("⁂"),
        Paragraph("“We missed it,” she whispers.", (None,)),
        Paragraph("A different landing", kind="heading"),
        Paragraph("“What now?”", (None,)),
        Paragraph("“Nothing happened,” he says.", (None,), section=1),
    ), {}, 5, id="scene-heading-and-section-boundaries"),
    pytest.param((
        Paragraph("“Wait,” Ada says, and Mara replies, “We cannot stay.”", ("Ada", "Mara")),
        Paragraph("“The road is blocked,” Edda says.", ("Edda",)),
        Paragraph("Mara says, “I can find another road.”", ("Mara",)),
        Paragraph("“Then show me,” she says.", (None,)),
    ), {}, 5, id="multiple-speakers-and-unresolved-pronoun"),
    pytest.param((
        Paragraph("Lara folds her arms. “I told you to wait here.”", ("Lara",)),
        Paragraph("Hugo clenches his fists. “I can explain.”", ("Hugo",)),
        Paragraph("“There isn't time,” he says.", (None,)),
        Paragraph("“Then leave,” she whispers.", (None,)),
        Paragraph("Lara says, “The rope is slipping again.”", ("Lara",)),
        Paragraph("“I have it now,” Hugo replies.", ("Hugo",)),
    ), {}, 6, id="pronouns-that-conflict-with-prior-action-evidence"),
    pytest.param((
        Paragraph("“Put the reel away,” Miki says.", ("Miki",)),
        Paragraph("“The handle is broken,” Robin replies.", ("Robin",)),
        Paragraph("“We can tie it with twine.”", (None,)),
        Paragraph("“There's enough in the bag.”", (None,)),
        Paragraph("Miki says, “Leave the spool here.”", ("Miki",)),
        Paragraph("“All right,” Robin replies.", ("Robin",)),
    ), {}, 6, id="consecutive-untagged-turns-are-not-guessed"),
)  # fmt: skip

_QUOTED = re.compile(r"“([^”]+)”|‘(.+?)’(?!\w)|«([^»]+)»")
_OUTER_MARKS = frozenset("“”‘’«»")


def manuscript(paragraphs: Sequence[Paragraph]) -> list[Sentence]:
    sentences = []
    for number, (source, _speakers, kind, section) in enumerate(paragraphs):
        for piece in split_sentences(source):
            sentences.append(Sentence(len(sentences), number, kind, piece, section))
    return sentences


def observed_roles(
    paragraphs: Sequence[Paragraph], sentences: Sequence[Sentence], lines: Mapping[int, Line]
) -> list[dict[int, tuple[bool, str | None]]]:
    """Map decisions back to the manuscript so a split sentence cannot conceal a wrong voice or lost text."""
    roles: list[dict[int, tuple[bool, str | None]]] = [{} for _ in paragraphs]
    cursors = [0] * len(paragraphs)
    assert set(lines) == {sentence.index for sentence in sentences}
    for sentence in sentences:
        paragraph = sentence.paragraph
        source = paragraphs[paragraph].source
        offset = source.index(sentence.text, cursors[paragraph])
        cursors[paragraph] = offset + len(sentence.text)
        line = lines[sentence.index]
        if not line.parts:
            roles[paragraph].update(dict.fromkeys(range(offset, cursors[paragraph]), (line.dialogue, line.speaker)))
        for part in line.parts:
            assert 0 <= part.start < part.end <= len(sentence.text)
            assert sentence.text[part.start : part.end] == part.text
            positions = range(offset + part.start, offset + part.end)
            assert roles[paragraph].keys().isdisjoint(positions)
            roles[paragraph].update(dict.fromkeys(positions, (part.quoted, part.speaker)))
    return roles


def score_manuscript(paragraphs: Sequence[Paragraph], aliases: Mapping[str, str]) -> Score:
    sentences = manuscript(paragraphs)
    roles = observed_roles(paragraphs, sentences, analyse(sentences, aliases=aliases))
    count = narration = 0
    quote_failures = []
    narrator_failures = []
    for number, (paragraph, actual) in enumerate(zip(paragraphs, roles, strict=True), start=1):
        source = paragraph.source
        cursor = 0
        expected = []
        for match, speaker in zip(_QUOTED.finditer(source), paragraph.speakers, strict=True):
            expected.append((cursor, match.start(), False, None))
            start, end = next(match.span(group) for group in (1, 2, 3) if match.start(group) != -1)
            expected.append((start, end, True, speaker))
            cursor = match.end()
        expected.append((cursor, len(source), False, None))
        for start, end, is_quote, speaker in expected:
            positions = [i for i in range(start, end) if not source[i].isspace() and source[i] not in _OUTER_MARKS]
            if not positions:
                continue
            count += is_quote
            narration += not is_quote
            if any(actual.get(i) != (is_quote, speaker) for i in positions):
                found = sorted({str(actual.get(i)) for i in positions})
                message = f"paragraph {number}, offset {start}: expected {(is_quote, speaker)}, found {found}"
                (quote_failures if is_quote else narrator_failures).append(message)
    return Score(count, narration, tuple(quote_failures), tuple(narrator_failures))


def assert_perfect(score: Score, quote_count: int) -> None:
    assert score.quotes == quote_count and score.narrator_ranges > 0
    assert not (score.wrong_quotes or score.wrong_narrator_ranges), (
        f"Quote attribution {score.quotes - len(score.wrong_quotes)}/{score.quotes}; "
        f"narrator separation {score.narrator_ranges - len(score.wrong_narrator_ranges)}/{score.narrator_ranges}\n"
        + "\n".join((*score.wrong_quotes, *score.wrong_narrator_ranges))
    )


@pytest.mark.parametrize(("paragraphs", "case_count", "quote_count"), (
    pytest.param(PRESENT_TENSE, 38, 38, id="1-present-tense-verbs"),
    pytest.param(NAMES_AND_TITLES, 12, 12, id="2-names-and-titles"),
    pytest.param(PRONOUNS, 10, 10, id="3-contextual-pronouns"),
    pytest.param(ACTIONS, 8, 8, id="4-action-beats"),
    pytest.param(MIXED, 10, 11, id="5-mixed-fixture"),
))  # fmt: skip
def test_issue_116_retest(paragraphs: Sequence[Paragraph], case_count: int, quote_count: int) -> None:
    assert sum(bool(paragraph.speakers) for paragraph in paragraphs) == case_count
    assert_perfect(score_manuscript(paragraphs, ALIASES), quote_count)


@pytest.mark.parametrize(("paragraphs", "aliases", "quote_count"), ADJACENT_CASES)
def test_adjacent_dialogue(paragraphs: Sequence[Paragraph], aliases: Mapping[str, str], quote_count: int) -> None:
    assert_perfect(score_manuscript(paragraphs, aliases), quote_count)


def test_cast_reader_preserves_the_narrator_around_inferred_and_explicit_voices(
    client: TestClient, services: Services
) -> None:
    response = client.post(
        "/api/documents/text", json={"title": "Dialogue fixture", "text": "\n\n".join(p.source for p in MIXED)}
    )
    assert response.status_code == 201
    document_id = str(response.json()["id"])
    route = f"/api/documents/{document_id}/characters"
    for name in (MIRA, LEON):
        aliases = [alias for alias, canonical in ALIASES.items() if canonical == name]
        assert client.put(f"{route}/aliases", json={"name": name, "aliases": aliases}).status_code == 200
    narrator, character = "kokoro:alpha", "chatterbox:alpha"
    assert client.put(route, json={"name": MIRA, "voiceId": character}).status_code == 200

    plans = {
        sentence.text: services.synthesis.plan_segment(document_id, sentence.index, sentence.text, narrator)
        for sentence in manuscript(MIXED)
    }
    interrupted = plans[MIXED[3].source]
    assert [(part.text, part.voice_id) for part in interrupted.parts] == [
        ("Wait,", character),
        ("the North Duchess whispers,", narrator),
        ("there’s a light among the trees.", character),
    ]
    assert plans[MIXED[5].source].voice_id == character
    assert plans["Mira draws a slow breath."].voice_id == narrator
    assert plans["“It’s too far away.”"].voice_id == character
    contextual = plans[MIXED[9].source]
    assert [(part.text, part.voice_id) for part in contextual.parts] == [
        ("I can see better from the roof,", character),
        ("she replies.", narrator),
    ]
