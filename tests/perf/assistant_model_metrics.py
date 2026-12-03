# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Measure local CPU retrieval with frozen TTSNative benchmark cases.

Scope: Embeddings, score calibration, evaluator metrics and memory sampling.
Does NOT belong: Downloading models, picking actions in production or generating prose.
"""

from __future__ import annotations

import re
import statistics
import threading
import time
import unicodedata
from pathlib import Path
from typing import Any, Self

import numpy as np
import onnxruntime as ort
import psutil
from ltts.assistant_slash import assistant_command_catalog

CATALOG = assistant_command_catalog().commands
EXTRA = {
    "explore": "Browse free public-domain titles bundled with the app.",
    "exports": "Open the page listing completed and unfinished audiobook exports.",
    "help": "Open product guides, walkthroughs and instructions for using the app.",
    "settings-appearance": "Change the visual layout, typography, theme and reading text size.",
    "settings-lan": "Pair a mobile phone or tablet so it can read on the local network.",
    "settings-storage": "Inspect local disk usage, change the limit for generated audio and clear the audio cache.",
    "voices": "Browse, preview and filter voices including accents and languages.",
    "write": "Go to Writing Desk and browse the manuscripts already saved there.",
    "simple-tts": "Open the short-form text-to-speech screen for a quick paste or reading only.",
    "correct-speaker": "Correct an existing selected quotation or passage to the right speaker or narrator.",
}


def timing(samples: list[float]) -> dict[str, float]:
    ordered = sorted(samples)
    return {
        "medianMs": round(statistics.median(ordered), 3),
        "p95Ms": round(ordered[int(0.95 * (len(ordered) - 1))], 3),
    }


class WorkingSet:
    def __init__(self, pid: int | None = None) -> None:
        self.process = psutil.Process(pid)
        self.start = self.process.memory_info().rss
        self.peak = self.start
        self.stop = threading.Event()
        self.sampler = threading.Thread(target=self._sample, daemon=True)

    def _sample(self) -> None:
        while not self.stop.wait(0.01):
            try:
                self.peak = max(self.peak, self.process.memory_info().rss)
            except psutil.NoSuchProcess:
                return

    def __enter__(self) -> Self:
        self.sampler.start()
        return self

    def __exit__(self, *_: object) -> None:
        self.stop.set()
        self.sampler.join()

    def report(self) -> dict[str, Any]:
        return {
            "peakMiB": round(self.peak / 2**20, 1),
            "addedMiB": round((self.peak - self.start) / 2**20, 1),
        }


def measure_routes(cases: list, outcomes: list, latencies: list[float]) -> dict:
    supported = [
        (row, result)
        for row, result in zip(cases, outcomes, strict=True)
        if row[1] is not None
    ]
    other = [
        (row, result)
        for row, result in zip(cases, outcomes, strict=True)
        if row[1] is None
    ]
    entity_cases = [(row, result) for row, result in supported if len(row) > 2]
    return {
        "supported": len(supported),
        "unsupportedOrAmbiguous": len(other),
        "correctIntent": sum(result["picked"] == row[1] for row, result in supported),
        "intentTop1": sum(
            result["ranked"][:1] == [row[1]] for row, result in supported
        ),
        "intentTop3": sum(row[1] in result["ranked"][:3] for row, result in supported),
        "wrongIntent": sum(
            result["picked"] not in (row[1], None) for row, result in supported
        ),
        "supportedAbstained": sum(result["picked"] is None for _, result in supported),
        "falseSuggestion": sum(result["picked"] is not None for _, result in other),
        "entityCases": len(entity_cases),
        "entityTop1": sum(
            result["entities"][:1] == [row[2]] for row, result in entity_cases
        ),
        "entityTop3": sum(
            row[2] in result["entities"][:3] for row, result in entity_cases
        ),
        "latency": timing(latencies),
        "cases": [
            {"text": row[0], "expected": row[1:], **result}
            for row, result in zip(cases, outcomes, strict=True)
        ],
    }


def measure_search(
    cases: list,
    ranks: list[list[str]],
    accepted: list[list[str]],
    latencies: list[float],
) -> dict:
    supported = [
        (row, raw, shown)
        for row, raw, shown in zip(cases, ranks, accepted, strict=True)
        if row[1]
    ]
    other = [shown for row, shown in zip(cases, accepted, strict=True) if not row[1]]
    return {
        "supported": len(supported),
        "unsupported": len(other),
        "top1": sum(bool(set(row[1]) & set(raw[:1])) for row, raw, _ in supported),
        "top3": sum(bool(set(row[1]) & set(raw[:3])) for row, raw, _ in supported),
        "acceptedTop1": sum(
            bool(set(row[1]) & set(shown[:1])) for row, _, shown in supported
        ),
        "acceptedTop3": sum(
            bool(set(row[1]) & set(shown[:3])) for row, _, shown in supported
        ),
        "falseSuggestion": sum(map(bool, other)),
        "latency": timing(latencies),
        "cases": [
            {
                "text": row[0],
                "expected": row[1],
                "ranked": raw[:3],
                "accepted": shown[:3],
            }
            for row, raw, shown in zip(cases, ranks, accepted, strict=True)
        ],
    }


def visible_corpus(data: dict) -> list:
    return [row for row in data["corpus"] if row[1] != "private"]


def pieces(word: str, vocabulary: dict[str, int]) -> list[int]:
    result = []
    start = 0
    while start < len(word):
        prefix = "##" if start else ""
        part = next(
            (
                end
                for end in range(len(word), start, -1)
                if prefix + word[start:end] in vocabulary
            ),
            None,
        )
        if part is None:
            return [vocabulary["[UNK]"]]
        result.append(vocabulary[prefix + word[start:part]])
        start = part
    return result


class Encoder:
    def __init__(self, asset: Path, arctic: bool) -> None:
        options = ort.SessionOptions()
        options.intra_op_num_threads = 4
        self.session = ort.InferenceSession(
            str(asset), sess_options=options, providers=["CPUExecutionProvider"]
        )
        self.inputs = {value.name for value in self.session.get_inputs()}
        self.vocab = {
            word: index
            for index, word in enumerate(
                asset.with_name("vocab.txt").read_text(encoding="utf-8").splitlines()
            )
        }
        self.arctic = arctic

    def embed(self, text: str, *, query: bool = False) -> np.ndarray:
        if self.arctic and query:
            text = "Represent this sentence for searching relevant passages: " + text
        normal = "".join(
            character
            for character in unicodedata.normalize("NFD", text.lower())
            if unicodedata.category(character) != "Mn"
        )
        words_ = re.findall(r"[\w]+|[^\w\s]", normal)
        tokens = [token for word in words_ for token in pieces(word, self.vocab)][:254]
        ids = np.array(
            [[self.vocab["[CLS]"], *tokens, self.vocab["[SEP]"]]], dtype=np.int64
        )
        inputs = {
            "input_ids": ids,
            "attention_mask": np.ones_like(ids),
            "token_type_ids": np.zeros_like(ids),
        }
        raw = self.session.run(
            None, {key: value for key, value in inputs.items() if key in self.inputs}
        )[0][0]
        pooled = raw[0] if self.arctic else raw.mean(axis=0)
        return pooled / np.linalg.norm(pooled)


def scored(
    keys: list[str], vectors: np.ndarray, query: np.ndarray
) -> list[tuple[str, float]]:
    return sorted(
        zip(keys, (float(score) for score in vectors @ query), strict=True),
        key=lambda row: -row[1],
    )


def cutoff(
    calibration: list[tuple[list[str], list[tuple[str, float]]]],
) -> tuple[float, float]:
    # Lock the operating point using calibration only. The held-out rows never enter this function.
    options = [
        (line, margin)
        for line in (*np.arange(0.15, 0.9, 0.025), 1.01)
        for margin in (0, 0.025, 0.05, 0.075, 0.1)
    ]

    def rating(option: tuple[float, float]) -> tuple[int, int, float]:
        proposals = [select(ranks, *option) for _, ranks in calibration]
        false = sum(
            bool(proposal)
            for (expected, _), proposal in zip(calibration, proposals, strict=True)
            if not expected
        )
        correct = sum(
            proposal in expected
            for (expected, _), proposal in zip(calibration, proposals, strict=True)
        )
        return -false, correct, -option[0] - option[1]

    return max(options, key=rating)


def select(ranks: list[tuple[str, float]], line: float, margin: float) -> str | None:
    return (
        ranks[0][0]
        if ranks[0][1] >= line and ranks[0][1] - ranks[1][1] >= margin
        else None
    )


def evaluate_encoder(data: dict, encoder: Encoder) -> dict:
    names = [entry.id for entry in CATALOG]
    actions = np.stack(
        [
            encoder.embed(
                f"{entry.label}. {entry.description} {EXTRA.get(entry.id, '')}"
            )
            for entry in CATALOG
        ]
    )
    books = list(data["books"])
    entities = np.stack(
        [encoder.embed(". ".join(data["books"][name])) for name in books]
    )
    corpus = visible_corpus(data)
    ids = [row[0] for row in corpus]
    passages = np.stack(
        [encoder.embed(f"{title}. {body}") for _, _, title, body in corpus]
    )
    cmd_cut = cutoff(
        [
            (
                [name] if name else [],
                scored(names, actions, encoder.embed(query, query=True)),
            )
            for query, name in data["commandCalibration"]
        ]
    )
    passage_cut = cutoff(
        [
            (expected, scored(ids, passages, encoder.embed(query, query=True)))
            for query, expected in data["searchCalibration"]
        ]
    )
    route_results, route_ms = [], []
    for case in data["commands"]:
        start = time.perf_counter()
        vector = encoder.embed(case[0], query=True)
        ranked = scored(names, actions, vector)
        found = scored(books, entities, vector)
        route_results.append(
            {
                "picked": select(ranked, *cmd_cut),
                "ranked": [name for name, _ in ranked[:3]],
                "entities": [name for name, _ in found[:3]],
            }
        )
        route_ms.append(1000 * (time.perf_counter() - start))
    raw, accepted, search_ms = [], [], []
    for query, _ in data["search"]:
        start = time.perf_counter()
        ranked = scored(ids, passages, encoder.embed(query, query=True))
        raw.append([code for code, _ in ranked[:3]])
        accepted.append(
            [code for code, similarity in ranked[:3] if similarity >= passage_cut[0]]
            if select(ranked, *passage_cut)
            else []
        )
        search_ms.append(1000 * (time.perf_counter() - start))
    return {
        "command": measure_routes(data["commands"], route_results, route_ms),
        "search": measure_search(data["search"], raw, accepted, search_ms),
        "thresholds": {"command": cmd_cut, "retrieval": passage_cut},
    }
