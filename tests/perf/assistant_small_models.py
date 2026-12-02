# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Compare TTSNative's current commands with local small-model suggestions.

Scope: Frozen synthetic cases, CPU latency/working set, ranking, and separate writing trials.
Does NOT belong: Downloading assets, changing the live library, or executing model suggestions.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sqlite3
import subprocess
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from hashlib import file_digest, sha256
from pathlib import Path
from typing import Any
from unittest.mock import patch
from uuid import uuid4

import httpx
from assistant_model_metrics import (
    CATALOG,
    EXTRA,
    Encoder,
    WorkingSet,
    evaluate_encoder,
    measure_routes,
    measure_search,
    timing,
    visible_corpus,
)
from ltts import assistant_builtin
from ltts.assistant_builtin import AssistantBuiltinCommand
from ltts.config import Settings
from ltts.container import build_services
from ltts.discovery.ranking import content_query, rank, words

FIXTURE = (
    Path(__file__).resolve().parents[1] / "fixtures" / "assistant-small-models.json"
)
VALIDATION = FIXTURE.with_name("assistant-search-validation.json")
CHAPTER = FIXTURE.with_name("assistant-writing-chapter.json")
ASSET_SHA256 = {
    "minilm": "b941bf19f1f1283680f449fa6a7336bb5600bdcd5f84d10ddc5cd72218a0fd21",
    "arctic-xs": "e6aa5e656466a73d7c3111e9a3378bd13e5b93af30eaac2b3f13fd56692589a1",
    "vocabulary": "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3",
    "smol": "f68203bfb98b1b1e8c64fac75fab10c4e36acac081609573b4df0fcc19c90dd9",
    "qwen": "3d0b790534fe4b79525fc3692950408dca41171676ed7e21db57af5c65ef6ab6",
}
# Sorted filenames and binary SHA-256 digests from the pinned Windows release ZIP.
CPU_RUNTIME_SHA256 = "259b8bf1873e1bbbd3c1c71a0f1f503fa0c7de640db734f9004568a1e723714c"


def file_sha256(path: Path) -> bytes:
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Missing or linked benchmark asset: {path.name}")
    with path.open("rb") as source:
        return file_digest(source, "sha256").digest()


def verify_asset(path: Path, expected: str) -> None:
    if file_sha256(path).hex() != expected:
        raise ValueError(f"SHA-256 mismatch for benchmark asset: {path.name}")


def verify_cpu_runtime(directory: Path) -> None:
    if directory.is_symlink() or directory.is_junction():
        raise ValueError(
            "The benchmark runtime must be an extracted release directory."
        )
    manifest = sha256()
    for file in sorted(directory.iterdir(), key=lambda path: path.name):
        manifest.update(file.name.encode("utf-8") + b"\0" + file_sha256(file))
    if manifest.hexdigest() != CPU_RUNTIME_SHA256:
        raise ValueError(
            "The CPU runtime differs from the pinned Windows release subset."
        )


def baseline_routes(data: dict, root: Path) -> dict:
    services = build_services(
        Settings(
            env="test", data_dir=root, working_directory=root, warm_up_engines=False
        )
    )
    books = {
        services.document_service.ingest_text(description, title).id: name
        for name, (title, _, description) in data["books"].items()
    }
    calls: list[tuple[str, dict]] = []
    real_action = assistant_builtin.run_builtin_action

    def trace(context: Any, conversation: str, name: str, arguments: dict) -> Any:
        calls.append((name, arguments))
        return real_action(context, conversation, name, arguments)

    outcomes, latencies = [], []
    first_doc = next(iter(books))
    with patch.object(assistant_builtin, "run_builtin_action", trace):
        for row in data["commands"]:
            calls.clear()
            start = time.perf_counter()
            context = (
                {
                    "screen": "reader",
                    "documentId": first_doc,
                    "sectionIndex": 0,
                    "segmentIndex": 0,
                }
                if row[1]
                in {
                    "save-bookmark",
                    "correct-speaker",
                    "list-characters",
                    "book-outline",
                }
                else None
            )
            body = AssistantBuiltinCommand.model_validate(
                {"conversationId": uuid4().hex, "command": row[0], "context": context}
            )
            reply = assistant_builtin.builtin_assistant_turn(body, services)
            latencies.append(1000 * (time.perf_counter() - start))
            tool, args = calls[-1] if calls else (None, {})
            proposed = bool(reply.proposals) or bool(
                tool == "find_books" and not args.get("resolve")
            )
            picked = (
                (
                    args.get("section")
                    if tool == "navigate"
                    else str(tool).replace("_", "-")
                )
                if proposed
                else None
            )
            found = [
                books[item["documentId"]]
                for output in reply.results
                for item in (output.data or {}).get("books", [])
                if item.get("documentId") in books
            ]
            identifier = args.get("documentId", args.get("document_id"))
            entities = [books[identifier]] if identifier in books else found
            outcomes.append(
                {
                    "picked": picked,
                    "ranked": [picked] if picked else [],
                    "entities": entities,
                }
            )
    return measure_routes(data["commands"], outcomes, latencies)


def baseline_search(data: dict) -> dict:
    # Exercise the production tokenizer, metadata ranker and exact FTS expression on the same rows.
    db = sqlite3.connect(":memory:")
    db.execute("CREATE VIRTUAL TABLE content USING fts5(id UNINDEXED,title,body)")
    rows = [(code, title, body) for code, _, title, body in visible_corpus(data)]
    db.executemany("INSERT INTO content VALUES(?,?,?)", rows)
    ranks, latencies = [], []
    for query, _ in data["search"]:
        start = time.perf_counter()
        term = content_query(query)
        content = (
            db.execute(
                "SELECT id FROM content WHERE content MATCH ? ORDER BY bm25(content)",
                (term,),
            ).fetchall()
            if term
            else []
        )
        labels = sorted(
            (value, code)
            for code, title, _ in rows
            if (value := rank(words(query), title)) >= 0
        )
        ranks.append(
            list(
                dict.fromkeys(
                    [code for _, code in labels] + [code for (code,) in content]
                )
            )
        )
        latencies.append(1000 * (time.perf_counter() - start))
    db.close()
    return measure_search(data["search"], ranks, ranks, latencies)


def baseline_writing(data: dict) -> list[dict]:
    results = []
    for item in data["writing"]:
        if item["baseline"] is None:
            continue
        start = time.perf_counter()
        text = re.sub(r"\b(\w+) \1\b", r"\1", item["text"], flags=re.IGNORECASE)
        text = re.sub(r"\bmakes the decision to\b", "decides to", text)
        text = re.sub(r", because\b", " because", text)
        text = re.sub(r"([^,.?!])’ (\w+ (?:says|replies)\.)", r"\1,’ \2", text)
        text = re.sub(r"(‘Wait) (\w+),’", r"\1, \2,’", text)
        results.append(
            {
                "id": item["id"],
                "text": text,
                "ms": round(1000 * (time.perf_counter() - start), 4),
            }
        )
    return results


@contextmanager
def native_cpu(runtime: Path, model: Path, port: int) -> Iterator:
    verify_cpu_runtime(runtime.parent)
    address = f"http://127.0.0.1:{port}"
    process = subprocess.Popen(
        [
            str(runtime),
            "--offline",
            "--model",
            str(model),
            "--n-gpu-layers",
            "0",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--threads",
            "4",
            "--ctx-size",
            "2048",
            "--parallel",
            "1",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        cwd=runtime.parent,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    memory = WorkingSet(process.pid)
    started = time.perf_counter()
    try:
        with (
            httpx.Client(base_url=address, trust_env=False, timeout=90) as client,
            memory,
        ):
            for _ in range(240):
                if process.poll() is not None:
                    raise RuntimeError(
                        f"The CPU runtime stopped during startup ({process.returncode})."
                    )
                try:
                    if client.get("/health", timeout=1).is_success:
                        break
                except httpx.HTTPError:
                    pass
                time.sleep(0.2)
            else:
                raise RuntimeError("The CPU runtime did not become ready.")
            yield client, memory, round(1000 * (time.perf_counter() - started), 3)
    finally:
        process.terminate()
        process.wait(timeout=20)


def complete(
    client: httpx.Client, instruction: str, text: str, *, qwen: bool, tokens: int
) -> tuple[str, float]:
    prompt = f"<|im_start|>system\n{instruction}<|im_end|>\n<|im_start|>user\n{text}<|im_end|>\n<|im_start|>assistant\n"
    if qwen:
        prompt += "<think>\n\n</think>\n\n"
    start = time.perf_counter()
    response = client.post(
        "/completion",
        json={
            "prompt": prompt,
            "temperature": 0,
            "seed": 17,
            "n_predict": tokens,
            "cache_prompt": True,
            "stop": ["<|im_end|>", "<|im_start|>"],
        },
        timeout=240 if tokens > 200 else 90,
    )
    response.raise_for_status()
    return str(response.json()["content"]).strip(), 1000 * (time.perf_counter() - start)


def evaluate_generator(data: dict, client: httpx.Client, *, qwen: bool) -> dict:
    output: dict[str, Any] = {"writing": []}
    if not qwen and data.get("commands"):
        options = {str(index): entry.id for index, entry in enumerate(CATALOG, 1)}
        prompt = (
            "Classify a single user instruction. Reply with only the number of the best action from this menu, or 0 if not supported or too vague. Never carry out an action.\n"
            + "\n".join(
                f"{index}: {entry.label} ({entry.id}). {EXTRA.get(entry.id, '')}"
                for index, entry in enumerate(CATALOG, 1)
            )
        )
        results, latencies = [], []
        for row in data["commands"]:
            raw, elapsed = complete(client, prompt, row[0], qwen=False, tokens=8)
            picked = options.get(raw.strip("."))
            results.append(
                {
                    "picked": picked,
                    "ranked": [picked] if picked else [],
                    "entities": [],
                    "raw": raw,
                }
            )
            latencies.append(elapsed)
        output["command"] = measure_routes(data["commands"], results, latencies)
    for item in data["writing"]:
        raw, elapsed = complete(
            client,
            "You are a careful fiction copy editor. Follow the user's editing instructions without inventing facts.",
            f"{item['task']}\n\n{item['text']}",
            qwen=qwen,
            tokens=item.get("outputTokens", 200),
        )
        text = raw.casefold()
        output["writing"].append(
            {
                "id": item["id"],
                "text": raw,
                "ms": round(elapsed, 2),
                "missingMarkers": [
                    fact for fact in item["required"] if fact.casefold() not in text
                ],
                "unexpectedMarkers": [
                    fact for fact in item["forbidden"] if fact.casefold() in text
                ],
            }
        )
    output["writingLatency"] = timing([row["ms"] for row in output["writing"]])
    return output


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "candidate", choices=("builtin", "minilm", "arctic-xs", "smol", "qwen")
    )
    parser.add_argument("--assets", type=Path, required=True)
    parser.add_argument("--reference", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--port", type=int, default=8953)
    parser.add_argument(
        "--search-validation",
        action="store_true",
        help="Use the independent mixed search cohort.",
    )
    parser.add_argument(
        "--writing-chapter",
        action="store_true",
        help="Run only the held-out chapter on a generative candidate.",
    )
    args = parser.parse_args()
    if args.writing_chapter and (
        args.candidate not in {"smol", "qwen"} or args.search_validation
    ):
        parser.error(
            "--writing-chapter requires smol or qwen without --search-validation"
        )
    fixture = CHAPTER if args.writing_chapter else FIXTURE
    data = json.loads(fixture.read_text(encoding="utf-8"))
    if args.search_validation:
        data["search"] = json.loads(VALIDATION.read_text(encoding="utf-8"))
    if args.candidate == "builtin":
        with (
            tempfile.TemporaryDirectory(prefix="ttsnative-research-") as temporary,
            WorkingSet() as memory,
        ):
            result = {
                "command": baseline_routes(data, Path(temporary)),
                "search": baseline_search(data),
                "writing": baseline_writing(data),
            }
    elif args.candidate in {"minilm", "arctic-xs"}:
        model = args.assets / f"{args.candidate}.onnx"
        verify_asset(model, ASSET_SHA256[args.candidate])
        verify_asset(args.assets / "vocab.txt", ASSET_SHA256["vocabulary"])
        with WorkingSet() as memory:
            start = time.perf_counter()
            encoder = Encoder(model, args.candidate == "arctic-xs")
            encoder.embed("Warm up this local encoder.")
            startup = 1000 * (time.perf_counter() - start)
            result = evaluate_encoder(data, encoder)
            result["startupMs"] = round(startup, 3)
    else:
        is_qwen = args.candidate == "qwen"
        model = args.reference if is_qwen else args.assets / "smollm2-135m-q4.gguf"
        if model is None:
            parser.error("--reference is required for the optional Qwen test")
        verify_asset(model, ASSET_SHA256[args.candidate])
        runtime = (
            args.assets
            / "cpu-runtime"
            / ("llama-server.exe" if os.name == "nt" else "llama-server")
        ).absolute()
        with native_cpu(runtime, model.resolve(), args.port) as (
            client,
            memory,
            startup,
        ):
            result = evaluate_generator(data, client, qwen=is_qwen)
            result["startupMs"] = startup
    result["workingSet"] = memory.report()
    result["catalogSize"] = len(CATALOG)
    result["modelActionsExecuted"] = 0
    args.output.write_text(
        json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
