# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Compare dialogue attribution on independently authored fiction before and after PR #125 hardening.

Scope: Reads the checked-in held-out fixture, runs the current parser and the exact starting PR
parser, and scores quoted spans, speaker decisions, unresolved lines and input integrity.
Does NOT belong: Speech synthesis, parser training, user manuscripts or tracked benchmark results.
"""

from __future__ import annotations

import argparse
import hashlib
import inspect
import json
import re
import shutil
import subprocess
import sys
from dataclasses import asdict, dataclass
from pathlib import Path
from types import ModuleType
from typing import Any

from ltts.documents import delivery

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / "tests" / "fixtures" / "dialogue-held-out.json"
BASELINE = "83ca5922617866f45db813cdca5a54955442ee7a"
PARSER_PATH = "apps/server/src/ltts/documents/delivery.py"


def baseline() -> ModuleType:
    """Load the reviewed repository's frozen parser from a local Git object, without changing the checkout."""
    git = shutil.which("git")
    if not git:
        raise SystemExit("Git is needed to read the pinned baseline.")
    result = subprocess.run(  # noqa: S603 - fixed command and exact object in this repository
        [git, "-C", str(ROOT), "show", f"{BASELINE}:{PARSER_PATH}"],
        capture_output=True,
        timeout=10,
        check=True,
    )
    module = ModuleType("_ttsnative_dialogue_baseline")
    # Dataclasses resolve their owning module at definition time.
    sys.modules[module.__name__] = module
    exec(  # noqa: S102 - only reviewed parser code at the fixed local Git revision above
        compile(result.stdout, f"{BASELINE}:{PARSER_PATH}", "exec"), module.__dict__
    )
    return module


@dataclass(frozen=True)
class Quote:
    text: str
    speaker: str | None


@dataclass
class Counts:
    segments: int = 0
    spans: int = 0
    named: int = 0
    correct: int = 0
    incorrect: int = 0
    unresolved: int = 0
    safe_abstention: int = 0
    missed_spans: int = 0
    extra_spans: int = 0
    index_mismatches: int = 0
    word_mismatches: int = 0

    def score(self) -> dict[str, int | float | None]:
        return {
            **asdict(self),
            "attribution_precision": _ratio(self.correct, self.correct + self.incorrect),
            "attribution_recall": _ratio(self.correct, self.named),
            "unresolved_rate": _ratio(self.unresolved, self.spans),
        }


def _ratio(value: int, total: int) -> float | None:
    return round(value / total, 4) if total else None


def _words(text: str) -> tuple[str, ...]:
    """Compare spans independent of whitespace, but retain apostrophes inside words."""
    return tuple(re.findall(r"[^\W_]+(?:'[^\W_]+)*", text.replace("’", "'").casefold()))


def _identity(speaker: str | None) -> str | None:
    return " ".join(speaker.casefold().split()) if speaker else None


def _quoted(line: Any, text: str) -> list[Quote]:
    if line.parts:
        return [Quote(part.text, getattr(part, "speaker", line.speaker)) for part in line.parts if part.quoted]
    return [Quote(text, line.speaker)] if line.dialogue else []


def _issue_scenes(pairs: list[tuple[str, str, str]]) -> list[dict[str, Any]]:
    """Keep literal vocabulary controls separate from the independently authored prose scenes."""
    scenes = []
    for present, past, speech in pairs:
        words = speech.rstrip("!?")
        ending = speech[-1] if speech[-1] in "!?" else ","
        segments = [
            {
                "index": index,
                "paragraph": index,
                "section": 0,
                "kind": "paragraph",
                "text": text,
                "quotes": [{"text": speech, "speaker": "Salma"}],
            }
            for index, text in enumerate(
                [f'Salma {present}, "{words}{ending if ending != "," else "."}"', f"“{words}{ending}” {past} Salma."]
            )
        ]
        scenes.append({"id": f"issue-116-{present}", "segments": segments})
    return scenes


def _case_lines(module: ModuleType, scene: dict[str, Any]) -> dict[int, Any]:
    supports_section = "section" in inspect.signature(module.Sentence).parameters
    sentences = [
        module.Sentence(
            s["index"], s["paragraph"], s["kind"], s["text"], **({"section": s["section"]} if supports_section else {})
        )
        for s in scene["segments"]
    ]
    tags = tuple(scene.get("customTags", ()))
    aliases = {"aliases": scene.get("aliases", {})} if "aliases" in inspect.signature(module.analyse).parameters else {}
    return module.analyse(sentences, tags, **aliases)


def _consume(expected: Quote, actual: list[Quote]) -> Quote | None:
    words = _words(expected.text)
    for index, quote in enumerate(actual):
        if _words(quote.text) == words:
            return actual.pop(index)
    return None


def _compare_quote(expected: Quote, actual: Quote | None, counts: Counts) -> str | None:
    counts.spans += 1
    counts.named += expected.speaker is not None
    if actual is None:
        counts.missed_spans += 1
        counts.unresolved += 1
        return f"missing span {expected.text!r} (expected {expected.speaker!r})"
    if actual.speaker is None:
        counts.unresolved += 1
        if expected.speaker is None:
            counts.safe_abstention += 1
            return None
        return f"unassigned {expected.text!r} (expected {expected.speaker!r})"
    if _identity(actual.speaker) == _identity(expected.speaker):
        counts.correct += 1
        return None
    counts.incorrect += 1
    return f"speaker {actual.speaker!r}, expected {expected.speaker!r} for {expected.text!r}"


def _compare_segment(segment: dict[str, Any], line: Any, counts: Counts) -> list[str]:
    expected = [Quote(**quote) for quote in segment["quotes"]]
    text = segment["text"]
    actual = _quoted(line, text) if line is not None else []
    problems = []
    if line is not None and line.parts and _words(" ".join(part.text for part in line.parts)) != _words(text):
        counts.word_mismatches += 1
        problems.append("narration/speech span splitting changed the source words")
    for quote in expected:
        if problem := _compare_quote(quote, _consume(quote, actual), counts):
            problems.append(problem)
    for quote in actual:
        counts.extra_spans += 1
        counts.incorrect += quote.speaker is not None
        problems.append(f"unexpected speech span {quote.text!r} (assigned {quote.speaker!r})")
    return problems


def evaluate(module: ModuleType, scenes: list[dict[str, Any]]) -> dict[str, Any]:
    counts = Counts()
    findings: dict[str, list[str]] = {}
    for scene in scenes:
        lines = _case_lines(module, scene)
        indexes = {segment["index"] for segment in scene["segments"]}
        counts.segments += len(indexes)
        details = []
        if missing_or_added := indexes.symmetric_difference(lines):
            counts.index_mismatches += len(missing_or_added)
            details.append(f"missing or extra sentence indexes: {sorted(missing_or_added)}")
        for segment in scene["segments"]:
            index = segment["index"]
            details.extend(f"{index}: {finding}" for finding in _compare_segment(segment, lines.get(index), counts))
        if details:
            findings[scene["id"]] = details
    return {"cases": len(scenes), **counts.score(), "findings": findings}


def _percent(number: float | None) -> str:
    return "—" if number is None else f"{number:.1%}"


def _print_run(label: str, groups: dict[str, dict[str, Any]], detailed: bool) -> None:
    print(label)
    for name, result in groups.items():
        print(
            f"  {name}: {result['correct']}/{result['named']} expected speakers correct, "
            f"{result['incorrect']} incorrect assignments, {result['unresolved']}/{result['spans']} unresolved spans "
            f"({_percent(result['unresolved_rate'])}), "
            f"{result['safe_abstention']} correctly left unknown "
            f"among {result['spans'] - result['named']} intended unknowns"
        )
        print(
            f"    Precision {_percent(result['attribution_precision'])}, "
            f"recall {_percent(result['attribution_recall'])}, "
            f"{result['missed_spans']} missed and {result['extra_spans']} extra speech spans, "
            f"{result['index_mismatches']} index and {result['word_mismatches']} source-word mismatches"
        )
        if detailed:
            for scene, problems in result["findings"].items():
                print(f"    {scene}:")
                for problem in problems:
                    print(f"      {problem}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--json", action="store_true", help="emit exact counts and findings as JSON")
    parser.add_argument("--details", action="store_true", help="list mismatches by scene in the text report")
    args = parser.parse_args()
    corpus = FIXTURE.read_bytes()
    fixture = json.loads(corpus)
    suites = {"Issue #116 verb controls": _issue_scenes(fixture["issueVerbs"]), "Held-out prose": fixture["cases"]}
    before = baseline()
    runs = {
        label: {name: evaluate(module, scenes) for name, scenes in suites.items()}
        for label, module in (("baseline", before), ("working tree", delivery))
    }
    corpus_hash = hashlib.sha256(corpus).hexdigest()
    if args.json:
        print(
            json.dumps(
                {"baseline": BASELINE, "fixture_sha256": corpus_hash, "runs": runs}, ensure_ascii=False, indent=2
            )
        )
        return
    print(f"Baseline {BASELINE[:8]}; held-out fixture SHA-256 {corpus_hash}")
    print("Precision is correct over all assigned spans. Recall is correct over expected named spans.")
    print("Unresolved includes missed spans. Source words are checked independently of punctuation.\n")
    for label, groups in runs.items():
        _print_run(label, groups, args.details)


if __name__ == "__main__":
    main()
