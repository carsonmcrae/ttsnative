# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Check recovery after an interrupted Chatterbox adapter merge.

Scope: The real worker adapter state machine with two tiny stand-in weights, through same-adapter
retry, switching voices and changing how strongly an adapter applies.
Does NOT belong: Model inference, training or real accelerator failures.
"""

from __future__ import annotations

import importlib
import sys
from contextlib import nullcontext
from types import SimpleNamespace
from typing import Any

import pytest

from ltts.config import REPO_ROOT


class ScalarTensor:
    """One weight or adapter factor with the operations used by a merge."""

    device = "cpu"
    dtype = float

    def __init__(self, value: float) -> None:
        self.value = value
        self.interrupt_add = False

    def detach(self) -> ScalarTensor:
        return self

    def to(self, _target: str | type[float], *, copy: bool = False) -> ScalarTensor:
        return ScalarTensor(self.value) if copy else self

    def __matmul__(self, other: ScalarTensor) -> ScalarTensor:
        return ScalarTensor(self.value * other.value)

    def t(self) -> ScalarTensor:
        return self

    def __mul__(self, factor: float) -> ScalarTensor:
        return ScalarTensor(self.value * factor)

    def add_(self, update: ScalarTensor) -> None:
        if self.interrupt_add:
            self.interrupt_add = False
            raise RuntimeError("interrupted merge")
        self.value += update.value

    def copy_(self, original: ScalarTensor) -> None:
        self.value = original.value


Weights = tuple[ScalarTensor, ScalarTensor]


@pytest.fixture
def merge(monkeypatch: pytest.MonkeyPatch) -> tuple[Any, Weights]:
    """The worker's adapter state over two weights, 10 and 20; adapter "first" adds 2 to each, any other 4."""
    monkeypatch.syspath_prepend(str(REPO_ROOT / "apps" / "chatterbox-worker" / "src"))
    tuning = importlib.import_module("ltts_chatterbox_worker.tuning")
    monkeypatch.setitem(sys.modules, "torch", SimpleNamespace(no_grad=nullcontext))
    first, second = ScalarTensor(10), ScalarTensor(20)
    layers = {"first": SimpleNamespace(weight=first), "second": SimpleNamespace(weight=second)}
    monkeypatch.setattr(tuning, "_layers", lambda _model: layers)

    def read_adapter(path: str, layers: dict[str, SimpleNamespace]) -> dict[str, tuple[ScalarTensor, ScalarTensor]]:
        factor = ScalarTensor(1 if path == "first" else 2)
        return {name: (ScalarTensor(1), factor) for name in layers}

    monkeypatch.setattr(tuning, "read_adapter", read_adapter)
    return tuning.Adapters(), (first, second)


@pytest.mark.parametrize(("next_adapter", "addition"), [("first", 2), (None, 0), ("other", 4)])
def test_worker_restores_partial_merge_before_the_next_voice(
    merge: tuple[Any, Weights], next_adapter: str | None, addition: int
) -> None:
    adapters, (first, second) = merge
    model = object()
    second.interrupt_add = True
    with pytest.raises(RuntimeError, match="interrupted merge"):
        adapters.use(model, "first")
    assert (first.value, second.value) == (12, 20)

    adapters.use(model, next_adapter)
    assert (first.value, second.value) == (10 + addition, 20 + addition)


def test_an_adapter_applies_at_the_strength_asked_for_from_the_original_weights(merge: tuple[Any, Weights]) -> None:
    adapters, (first, second) = merge
    model = object()
    for strength, addition in ((0.5, 1), (1.0, 2), (0.5, 1)):  # never added on top of an earlier strength
        adapters.use(model, "first", strength)
        assert (first.value, second.value) == (10 + addition, 20 + addition)
    first.value = 99  # the same adapter at the same strength is already merged, so nothing is touched
    adapters.use(model, "first", 0.5)
    assert first.value == 99
    adapters.use(model, None)
    assert (first.value, second.value) == (10, 20)
