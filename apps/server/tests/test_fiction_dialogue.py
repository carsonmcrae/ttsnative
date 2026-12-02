# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Original fiction regressions and held-out attribution examples for issue #116.

Scope: Realistic quotation boundaries, speech morphology, ambiguous narrator context, and exact
source ranges. Does NOT belong: User manuscripts, engine tests, or saved cast and UI workflows.
"""

from __future__ import annotations

from collections.abc import Mapping

import pytest

from ltts.documents.delivery import DIALOGUE, NARRATION, QUESTION, Line, Sentence, analyse, characters
from ltts.documents.segmenter import split_sentences

# The issue reporter's examples are listed explicitly so the grammar cannot supply its own test answers.
REQUESTED_FORMS = (
    ("yells", "yelled"), ("screams", "screamed"), ("roars", "roared"), ("snaps", "snapped"),
    ("murmurs", "murmured"), ("mutters", "muttered"), ("mumbles", "mumbled"), ("sighs", "sighed"),
    ("breathes", "breathed"), ("replies", "replied"), ("answers", "answered"), ("explains", "explained"),
    ("continues", "continued"), ("adds", "added"), ("remarks", "remarked"), ("exclaims", "exclaimed"),
    ("cries", "cried"), ("laughs", "laughed"), ("inquires", "inquired"), ("wonders", "wondered"),
    ("demands", "demanded"), ("calls", "called"), ("commands", "commanded"), ("growls", "growled"),
    ("barks", "barked"), ("declares", "declared"), ("states", "stated"), ("chuckles", "chuckled"),
    ("gasps", "gasped"), ("pleads", "pleaded"), ("begs", "begged"), ("observes", "observed"),
    ("notes", "noted"), ("questions", "questioned"), ("says", "said"), ("asks", "asked"),
    ("whispers", "whispered"), ("shouts", "shouted"),
)  # fmt: skip


def fiction(*paragraphs: str, tags: tuple[str, ...] = (), aliases: Mapping[str, str] | None = None) -> list[Line]:
    segments: list[Sentence] = []
    for paragraph, text in enumerate(paragraphs):
        for segment in split_sentences(text):
            segments.append(Sentence(len(segments), paragraph, "paragraph", segment))
    return list(analyse(segments, tags, aliases).values())


@pytest.mark.parametrize(("present", "past"), REQUESTED_FORMS)
def test_issue_116_recognizes_all_requested_forms_in_both_directions(present: str, past: str) -> None:
    for verb in (present, past):
        assert [line.speaker for line in fiction(
            f'The Wolf Prince {verb}, "A storm is coming."',
            f'"Listen to the oak," {verb} Alpha Female.',
        )] == ["Wolf Prince", "Alpha Female"]  # fmt: skip


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ("Asha quietly murmurs, “Take the third road.”", "Asha"),
        ("“Take the third road,” Asha murmured quietly.", "Asha"),
        ("“Take the third road,” quietly murmured Asha.", "Asha"),
        ("Asha is barely whispering, “Do not wake the dog.”", "Asha"),
        ("“Do not wake the dog,” was whispering Asha.", "Asha"),
        ("Asha sang, “Now the waters rise.”", "Asha"),
        ("Asha cries out, “The flame has turned blue!”", "Asha"),
        ("“There is another stair,” chimes in Asha.", "Asha"),
        ("“This is not mine,” Asha shot back.", "Asha"),
        ("“Then I will go,” Asha said again.", "Asha"),
        ("“Then I will go,” watches Asha carefully.", None),
        ("Mira de la Cruz may be listening to “gardens”.", None),
        ("Mira de la Cruz arguably replies, “Watch the bridge.”", "Mira de la Cruz"),
        ("Asha had whispers, “The soldiers have gone.”", None),
        ("Asha whispering, “The arch is open.”", None),
    ],
)
def test_modifier_particle_progressive_and_irregular_grammar(source: str, expected: str | None) -> None:
    assert [line.speaker for line in fiction(source)] == [expected]


@pytest.mark.parametrize(
    ("saved", "spoken"),
    [
        ("glints softly", "glinted softly"),
        ("glinted softly", "glints softly"),
        ("chant softly", "chants softly"),
        ("stows away", "stowed away"),
        ("coined gently", "coins gently"),
        ("quietly glints", "quietly glinted"),
        ("glints", "was glinting"),
        ("Glints At Them", "glinted at them"),
    ],
)
def test_saved_attribution_phrase_generalizes_to_inflections_without_changing_its_words(
    saved: str, spoken: str
) -> None:
    assert fiction(f'Asha {spoken}, "Pass the key."', tags=(saved,))[0].speaker == "Asha"


def test_saved_phrase_without_a_verb_does_not_assign_speech() -> None:
    line = fiction("Asha quietly softly, “Pass the key.”", tags=("quietly softly",))[0]
    assert line.speaker is None


def test_aliases_match_full_subjects_with_casefolding_and_exact_word_boundaries() -> None:
    aliases = {"The Prince": "Wolf Prince", "brother Vale": "Marcus Vale", "SÈVE": "Sève"}
    result = fiction(
        "“Find shelter,” the prince murmurs.",
        "Brother vale grimly says, “The river is rising.”",
        "sève whispered, “There’s no shelter here.”",
        "sève whispered, “We found another cave.”",
        "“They’re coming,” the princess murmurs.",
        "The prince turns toward the door. “Look!”",
        aliases=aliases,
    )
    assert [line.speaker for line in result] == [
        "Wolf Prince",
        "Marcus Vale",
        "Sève",
        "Sève",
        None,
        None,
        "Wolf Prince",
    ]
    assert result[-1].suggestion is None and result[-1].evidence == "nearby_action"


def test_only_actual_continuations_inherit_a_speaker() -> None:
    lines = fiction(
        "“Really? Hear me out,” Imani replies. “That’s another voice.”",
        "“Stay here,” whispered Rainer. “Unlabeled.”",
        "“Ready?”",
    )
    assert [line.speaker for line in lines] == ["Imani", "Imani", None, "Rainer", None, None]
    assert (lines[0].style, lines[0].evidence) == (QUESTION, "quote_continuation")
    assert (lines[2].suggestion, lines[2].evidence) == ("Imani", "adjacent_dialogue")
    assert (lines[4].suggestion, lines[5].suggestion) == ("Rainer", None)


def test_nested_quotes_single_quotes_and_apostrophes_preserve_text() -> None:
    text = "Dara says, “He said ‘we’ll go,’ but it’s too late.”"
    line = fiction(text)[0]
    assert [part.text for part in line.parts] == ["Dara says,", "He said ‘we’ll go,’ but it’s too late."]
    assert line.speaker == "Dara"
    assert all(part.text == text[part.start : part.end] for part in line.parts)
    assert fiction("“Ollie’s torch,” Élodie says.")[0].speaker == "Élodie"
    assert fiction("'She's here,' says Declan.")[0].speaker == "Declan"
    assert fiction("Jules hears the guards' steps.")[0].style == NARRATION
    assert fiction("'Tis the end of our trail.")[0].parts == ()
    assert fiction("Dara says, “No one saw the ‹silver› mark.”")[0].speaker == "Dara"
    assert fiction('Dara says, "It was "warm" in the cellar."')[0].speaker == "Dara"


def test_mixed_dialogue_keeps_two_speakers_and_in_between_narration_separate() -> None:
    text = "Nicole murmurs, “Yes,” and Marcus answers, “No.”"
    line = fiction(text)[0]
    assert line.speaker is None
    assert [(part.text, part.speaker) for part in line.parts] == [
        ("Nicole murmurs,", None), ("Yes,", "Nicole"), ("and Marcus answers,", None), ("No.", "Marcus"),
    ]  # fmt: skip
    assert characters({0: line}) == [("Marcus", 1), ("Nicole", 1)]
    joined = fiction("“No,” Ada says, and Mara replies, “Wait.”")[0]
    assert [part.speaker for part in joined.parts] == ["Ada", None, "Mara"]
    incomplete = fiction("“No,” Ada keeps her voice low, but Mara replies, “Wait.”")[0]
    assert [part.speaker for part in incomplete.parts] == [None, None, None]
    interrupted = fiction("“No,” Imani murmurs, “this isn’t the right door.”")[0]
    assert [part.speaker for part in interrupted.parts] == ["Imani", None, "Imani"]


def test_conflicting_tags_and_ungrounded_pronouns_stay_unresolved() -> None:
    conflict = fiction("Nicole says, “Look behind you,” Marcus warns.")[0]
    pronoun = fiction("“Out of the way,” he says quietly.")[0]
    grounded = fiction("The Wolf Prince lowers his gaze. “Out of the way,” he says quietly.")[-1]
    assert (conflict.speaker, conflict.evidence, conflict.suggestion) == (None, "conflicting_tags", None)
    assert (pronoun.speaker, pronoun.evidence) == (None, "pronoun")
    assert (grounded.speaker, grounded.evidence, grounded.suggestion) == ("Wolf Prince", "pronoun", None)
    for action, pronoun in (("Mira nods", "she"), ("Mira glances toward Leo", "he")):
        uncertain = fiction(f"{action}. “Go,” {pronoun} says.")[-1]
        assert (uncertain.speaker, uncertain.suggestion) == (None, "Mira")


def test_explicit_speech_tag_takes_precedence_over_a_competing_nearby_action() -> None:
    lines = fiction("Lena folds her arms. “Who goes there?” Oskar asks.")
    assert [(line.dialogue, line.speaker) for line in lines] == [(False, None), (True, "Oskar"), (False, None)]


@pytest.mark.parametrize("source", ["— We leave before dawn, Asha whispers.", "—We leave before dawn — Asha whispers."])
def test_em_dash_dialogue_needs_explicit_evidence_and_preserves_narration(source: str) -> None:
    line = fiction(source)[0]
    assert line.speaker == "Asha"
    assert [part.speaker for part in line.parts] == ["Asha", None]
    assert not fiction("— A list item, no attribution.")[0].dialogue


def test_chapters_headings_and_scene_breaks_cut_context_without_renumbering() -> None:
    shared = [
        Sentence(8, 5, "paragraph", "“Guess who?”,", 1),
        Sentence(9, 5, "paragraph", "Imani says.", 2),
        Sentence(10, 5, "paragraph", "“The key has rusted.", 2),
        Sentence(12, 5, "heading", "The old fort", 2),
        Sentence(14, 5, "paragraph", "A guard moves toward the ramp.", 2),
        Sentence(15, 5, "paragraph", "‘Nothing will bring us back.’", 2),
        Sentence(16, 5, "paragraph", "* * *", 2),
        Sentence(17, 5, "paragraph", "Imani says.", 2),
    ]
    lines = analyse(shared)
    assert list(lines) == [8, 9, 10, 12, 14, 15, 16, 17]
    assert lines[8].speaker is None and lines[15].speaker is None
    assert all(lines[index].style == NARRATION for index in (9, 12, 14, 16, 17))


# Separate examples authored before running the parser against them. These are also used for the
# baseline comparison. They intentionally include clearly unassigned passages and ordinary actions.
HELD_OUT_DIALOGUE: tuple[tuple[str, str, str | None], ...] = (
    ("initial tag", "The Ash Warden murmurs, “The stars have drifted.”", "Ash Warden"),
    ("final tag", "“Nothing stays forever,” says Dima.", "Dima"),
    ("before adverb", "Dima softly replies, “The iron remembers.”", "Dima"),
    ("after adverb", "“That’s a bad omen,” says Dima slowly.", "Dima"),
    ("progressive", "Dima was murmuring, “Come back to me.”", "Dima"),
    ("irregular", "“The tide will carry you,” sang Dara.", "Dara"),
    ("interruption", "“Turn back,” Élodie retorts, “while the gate still stands.”", "Élodie"),
    ("curly single", "Dima whispered, ‘There are threads on the floor.’", "Dima"),
    ("parenthetical voice", "Dima thinks about the sign “No Way Out.”", None),
    ("embedded identification", "“The Ash Warden reads the warrant and notes the wrong date.”", None),
    ("unclear pronoun", "“Those are old roots,” she says.", None),
    ("ordinary ambiguous verb", "The Ash Warden calls the cloister bell “Nettle.”", None),
    ("detached action", "“There’s water coming through the floor?” Dima reads the ledger.", None),
    ("ordinary em dash", "— A corridor on the left, beyond the arch.", None),
    ("attributed em dash", "— Come to the landing, Dima says.", "Dima"),
    ("ordinary internal monologue", "It was going to be a long night. Could she hold the gate?", None),
)


@pytest.mark.parametrize(("label", "source", "expected"), HELD_OUT_DIALOGUE)
def test_held_out_fiction(label: str, source: str, expected: str | None) -> None:
    speakers = {line.speaker for line in fiction(source) if line.speaker is not None}
    assert speakers == ({expected} if expected else set()), label


def test_plain_dialogue_without_inferred_speaker_is_still_dialogue() -> None:
    line = fiction("“The trail turns south.”")[0]
    assert line.dialogue and line.speaker is None and line.style == DIALOGUE
