# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify engine acceleration controls and state.
Scope: Host authorization, settings and device diagnostics.
Does NOT belong: Physical GPU qualification.

Processing preferences and failures with controlled worker and hardware substitutes."""

from __future__ import annotations

import sys
import threading
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from chatterbox_harness import fake_chatterbox, mark_fake_runtime
from ltts import hardware
from ltts.app import create_app
from ltts.config import Settings
from ltts.container import build_services
from ltts.engines.base import VoiceSpec
from ltts.engines.chatterbox import ChatterboxEngine
from ltts.engines.chatterbox_device import ChatterboxDevice
from ltts.engines.kokoro import KokoroEngine
from ltts.engines.worker_client import WorkerAcceleratorError, WorkerClient, WorkerError, WorkerProcessError
from ltts.errors import ConflictError, EngineUnavailableError
from ltts.lan.policy import refused_remotely

PREFERENCE_ROUTE = "/api/engines/chatterbox/performance"


@pytest.fixture
def engine(settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[ChatterboxEngine]:
    instance = fake_chatterbox(settings, tmp_path / "worker", monkeypatch)
    mark_fake_runtime(instance, "cuda")
    yield instance
    instance.close()


def test_runtime_initialization_and_inference_are_separate(engine: ChatterboxEngine) -> None:
    status = engine.info().performance
    assert status and status.runtime == "PyTorch (CUDA build)" and status.preference == "auto"
    assert status.initialized_device is status.last_inference_device is None
    assert engine._ensure_worker()["device"] == "cuda"
    status = engine.info().performance
    assert status and status.initialized_device == "cuda" and status.last_inference_device is None
    engine.synthesize("Hello world.", VoiceSpec("default"), 1.0)
    status = engine.info().performance
    assert status and status.last_inference_device == "cuda"
    engine.set_preference("cpu")
    engine.synthesize("Another sentence.", VoiceSpec("default"), 1.0)
    status = engine.info().performance
    assert status and status.last_inference_device == "cpu" and status.initialized_device == "cpu"
    replacement = ChatterboxEngine(engine._settings, engine._store, engine._project)
    assert replacement.info().performance == status.model_copy(
        update={"initialized_device": None, "last_inference_device": None}
    )


@pytest.mark.parametrize("failure", [WorkerError, OSError])
def test_cuda_startup_failure_falls_back_once(
    engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch, failure: type[Exception]
) -> None:
    real_load = engine._load
    attempts: list[str] = []

    def load(device: str) -> dict[str, Any]:
        attempts.append(device)
        if device == "cuda":
            raise failure("private path")
        return real_load(device)

    monkeypatch.setattr(engine, "_load", load)
    for _ in range(2):
        engine.synthesize("Hello world.", VoiceSpec("default"), 1.0)
    assert attempts == ["cuda", "cpu", "cpu"]
    status = engine.info().performance
    assert status and status.last_inference_device == "cpu" and status.notice and "CPU mode" in status.notice
    engine.set_preference("auto")
    engine._ensure_worker()
    assert attempts[-2:] == ["cuda", "cpu"]


def test_force_cuda_reports_unavailable_without_cpu_fallback(
    engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine.set_preference("cuda")
    mark_fake_runtime(engine, "cpu")
    with pytest.raises(EngineUnavailableError, match="Install Chatterbox for NVIDIA"):
        engine.synthesize("Hello.", VoiceSpec("default"), 1.0)
    mark_fake_runtime(engine, "cuda")
    calls: list[str] = []

    def load(device: str) -> dict[str, Any]:
        calls.append(device)
        raise WorkerError("CUDA did not initialize")

    monkeypatch.setattr(engine, "_load", load)
    for _ in range(2):
        with pytest.raises(EngineUnavailableError) as failure:
            engine.synthesize("Hello.", VoiceSpec("default"), 1.0)
        assert failure.value.code == "accelerator_unavailable"
    assert calls == ["cuda"]


def test_explicit_load_replaces_running_worker_and_refuses_ambiguous_device(
    engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert engine._ensure_worker("cuda")["device"] == "cuda"
    prior_worker = engine._worker
    assert engine._ensure_worker("cpu")["device"] == "cpu"
    assert prior_worker and not prior_worker.running and engine._initialized_device() == "cpu"
    engine.close()
    monkeypatch.setattr(WorkerClient, "call", lambda *_args, **_fields: {"provider": "unknown"})
    with pytest.raises(WorkerError, match="did not initialize"):
        engine._ensure_worker("cpu")
    assert engine._initialized_device() is None


@pytest.mark.parametrize("phase", ["load", "synthesize"])
def test_cuda_timeout_releases_queue_without_disabling_gpu(
    engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch, phase: str
) -> None:
    original = WorkerClient.call
    calls = []

    def timeout(worker: WorkerClient, op: str, seconds: float, **fields: Any) -> dict[str, Any]:
        calls.append(op)
        if op == phase:
            raise WorkerProcessError("private passage", code="engine_timeout")
        return original(worker, op, seconds, **fields)

    with monkeypatch.context() as patch:
        patch.setattr(WorkerClient, "call", timeout)
        with pytest.raises(WorkerProcessError, match="NVIDIA GPU") as caught:
            engine.synthesize("Hello.", VoiceSpec("default"), 1.0)
    assert calls == (["load"] if phase == "load" else ["load", "synthesize"])
    assert caught.value.code == f"chatterbox_cuda_{phase}_timeout"
    assert engine._worker is None
    engine.synthesize("Retry.", VoiceSpec("default"), 1.0)
    status = engine.info().performance
    assert status and status.last_inference_device == "cuda" and not status.diagnostic_code


def test_cpu_inference_failure_propagates_without_retry(
    engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine.set_preference("cpu")
    engine._ensure_worker()
    assert engine._worker

    def fail(*_args: object, **_fields: object) -> None:
        raise WorkerProcessError("stopped")

    monkeypatch.setattr(engine._worker, "call", fail)
    with pytest.raises(WorkerProcessError, match="stopped"):
        engine.synthesize("Hello.", VoiceSpec("default"), 1.0)
    assert engine._initialized_device() == "cpu"


def test_prefer_gpu_with_cpu_runtime_reports_missing_dependency(engine: ChatterboxEngine) -> None:
    engine.set_preference("gpu")
    mark_fake_runtime(engine, "cpu")
    engine.synthesize("Hello.", VoiceSpec("default"), 1.0)
    status = engine.info().performance
    assert status and status.last_inference_device == "cpu" and status.notice
    assert status.diagnostic_code is None and "Install Chatterbox" in status.notice


@pytest.mark.parametrize(
    ("error", "code"),
    [
        (WorkerProcessError, WorkerProcessError.code),
        (WorkerAcceleratorError, "accelerator_out_of_memory"),
        (WorkerAcceleratorError, "accelerator_unavailable"),
    ],
)
def test_auto_cuda_synthesis_retries_on_cpu_after_recoverable_failure(
    engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch, error: type[WorkerError], code: str
) -> None:
    engine._ensure_worker()
    assert engine._worker is not None

    def fail(*_args: object, **_fields: object) -> dict[str, Any]:
        raise error("private narration", code=code)

    monkeypatch.setattr(engine._worker, "call", fail)
    engine.synthesize("Hello.", VoiceSpec("default"), 1.0)
    status = engine.info().performance
    assert status and status.last_inference_device == "cpu" and status.notice
    assert status.diagnostic_code == code


def test_required_cuda_reports_incompatible_kernel_without_cpu_retry(
    engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine.set_preference("cuda")
    engine._ensure_worker()
    assert engine._worker is not None

    def fail(*_args: object, **_fields: object) -> dict[str, Any]:
        raise WorkerAcceleratorError("private narration", code="accelerator_unavailable")

    monkeypatch.setattr(engine._worker, "call", fail)
    with pytest.raises(EngineUnavailableError) as error:
        engine.synthesize("Hello.", VoiceSpec("default"), 1.0)
    assert error.value.code == "accelerator_unavailable"
    status = engine.info().performance
    assert status and status.last_inference_device is None and status.initialized_device is None


def test_device_switch_waits_for_current_synthesis(engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch) -> None:
    in_flight = threading.Event()
    finish = threading.Event()
    original = WorkerClient.call

    def held(worker: WorkerClient, operation: str, timeout: float, **fields: Any) -> dict[str, Any]:
        if operation == "synthesize" and (worker.loaded or {}).get("device") == "cuda":
            in_flight.set()
            assert finish.wait(10), "test failed to release the current synthesis"
        return original(worker, operation, timeout, **fields)

    monkeypatch.setattr(WorkerClient, "call", held)
    with ThreadPoolExecutor(max_workers=2) as pool:
        clip = pool.submit(engine.synthesize, "Hello world.", VoiceSpec("default"), 1.0)
        assert in_flight.wait(10)
        switched = pool.submit(engine.set_preference, "cpu")
        assert not switched.done()
        finish.set()
        assert clip.result(timeout=10).samples.size > 0
        assert switched.result(timeout=10).preference == "cpu"
    engine.synthesize("Following sentence.", VoiceSpec("default"), 1.0)
    status = engine.info().performance
    assert status and status.last_inference_device == "cpu"


def test_preference_change_is_local_validated_and_does_not_touch_other_engines(
    settings: Settings, engine: ChatterboxEngine
) -> None:
    services = build_services(settings, engine_factory=lambda _settings, store: [engine, KokoroEngine(store)])
    with TestClient(create_app(settings, services=services), headers={"X-LTTS-Client": "web"}) as client:
        response = client.put(PREFERENCE_ROUTE, json={"preference": "gpu"})
        assert response.status_code == 200 and response.json()["preference"] == "gpu"
        assert client.put(PREFERENCE_ROUTE, json={"preference": "xpu"}).status_code == 422
        assert client.put("/api/engines/kokoro/performance", json={"preference": "cpu"}).status_code == 409
    assert refused_remotely("PUT", PREFERENCE_ROUTE)


def test_cannot_switch_while_training(engine: ChatterboxEngine) -> None:
    engine._training = True
    with pytest.raises(ConflictError, match="current job"):
        engine.set_preference("cpu")


def test_invalid_saved_device_is_ignored(tmp_path: Path) -> None:
    saved = tmp_path / "chatterbox-device"
    for payload in (b"bad device", b"\xa0"):
        saved.write_bytes(payload)
        assert ChatterboxDevice(saved).preference == "auto"


def test_windows_display_and_cpu_detection(monkeypatch: pytest.MonkeyPatch) -> None:
    amd = r"System\CurrentControlSet\Control\Video\{A}\0000"
    intel = r"System\CurrentControlSet\Control\Video\{B}\0000"
    virtual = r"System\CurrentControlSet\Services\BasicDisplay"
    paths = [amd, amd.replace("0000", "0001"), intel, virtual, "missing"]
    mapping = ["\\Registry\\Machine\\" + path for path in paths] + [123, "invalid"]
    registry = {
        hardware._WINDOWS_CPU_KEY: {"ProcessorNameString": "  Ryzen test  "},
        amd: {"DriverDesc": "AMD test", "MatchingDeviceId": "pci\\ven_1002&dev_1234"},
        intel: {"DriverDesc": "Intel test", "MatchingDeviceId": "pci\\ven_8086&dev_5678"},
        virtual: {"DriverDesc": "Virtual display", "MatchingDeviceId": "virtual"},
    }

    def open_key(_root: str, path: str) -> Any:
        if path != hardware._WINDOWS_VIDEO_KEY and path not in registry:
            raise OSError("missing simulated registry key")
        return nullcontext(path)

    monkeypatch.setitem(
        sys.modules,
        "winreg",
        SimpleNamespace(
            HKEY_LOCAL_MACHINE="machine",
            OpenKey=open_key,
            QueryInfoKey=lambda _key: (0, len(mapping), 0),
            EnumValue=lambda _key, index: ("path", mapping[index], 1),
            QueryValueEx=lambda key, name: (registry[key][name], 1),
        ),
    )
    monkeypatch.setattr(hardware, "sys", SimpleNamespace(platform="win32"))
    detect_cpu = hardware.detect_cpu.__wrapped__
    assert detect_cpu() == "Ryzen test"
    assert [device.vendor for device in hardware._platform_adapters()] == ["AMD", "Intel"]
    monkeypatch.setattr(sys.modules["winreg"], "OpenKey", lambda *_args: open_key("", "missing"))
    monkeypatch.setattr(hardware, "platform", SimpleNamespace(processor=lambda: "", machine=lambda: "x64"))
    assert detect_cpu() == "x64" and hardware._platform_adapters() == []
    monkeypatch.setattr(hardware, "sys", SimpleNamespace(platform="darwin"))
    assert hardware._platform_adapters() == []


def test_linux_drm_reports_pci_identity_and_known_memory(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    discrete = tmp_path / "card0" / "device"
    unreported = tmp_path / "card1" / "device"
    connector = tmp_path / "card0-DP-1"
    for directory in (discrete, unreported, connector):
        directory.mkdir(parents=True)
    (discrete / "vendor").write_text("0x1002")
    (discrete / "device").write_text("0x1234")
    (discrete / "product_name").write_text("AMD Radeon")
    (discrete / "mem_info_vram_total").write_text("2147483648")
    (unreported / "vendor").write_text("0x8765")
    (unreported / "device").write_text("0x12AB")
    (tmp_path / "card2").mkdir()
    devices = hardware._linux_adapters(tmp_path)
    assert [(gpu.vendor, gpu.name, gpu.memory_mb) for gpu in devices] == [
        ("AMD", "AMD Radeon", 2048),
        ("Other", "Other graphics (0x12AB)", None),
    ]
    monkeypatch.setattr(hardware, "sys", SimpleNamespace(platform="linux"))
    monkeypatch.setattr(hardware, "_linux_value", lambda _path: "cpu cores: 4\nmodel name: Intel test")
    assert hardware.detect_cpu.__wrapped__() == "Intel test"
    monkeypatch.setattr(hardware, "_linux_value", lambda _path: "cpu cores: 4")
    monkeypatch.setattr(hardware, "platform", SimpleNamespace(processor=lambda: "ARM", machine=lambda: "arm64"))
    assert hardware.detect_cpu.__wrapped__() == "ARM"


def test_startup_status_and_local_idle_choice(
    settings: Settings, engine: ChatterboxEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    route = "/api/engines/chatterbox/startup"
    services = build_services(settings, engine_factory=lambda _settings, _store: [engine])
    assert refused_remotely("PUT", route) and not refused_remotely("GET", route)
    with TestClient(create_app(settings, services=services), headers={"X-LTTS-Client": "web"}) as client:
        assert client.get(route).json() == {"idle": "default", "phase": "idle"}
        assert client.put(route, json={"idle": "forever"}).status_code == 422
        assert client.put(route, json={"idle": "30"}).json()["idle"] == "30"
        assert ChatterboxEngine(settings, engine._store).startup.idle_choice == "30"
        original = WorkerClient.call
        phases = []

        def observe(worker: WorkerClient, *args: Any, **kwargs: Any) -> dict[str, Any]:
            phases.append(client.get(route).json()["phase"])
            return original(worker, *args, **kwargs)

        def verifying(_artifact: str) -> None:
            phases.append(client.get(route).json()["phase"])
            assert client.put(route, json={"idle": "60"}).status_code == 409

        monkeypatch.setattr(engine._store, "require_intact", verifying)
        monkeypatch.setattr(WorkerClient, "call", observe)
        engine._ensure_worker()
        worker = engine._worker
        assert worker is not None and worker.idle_unload_s == 1800
        assert phases == ["verifying", "loading"]
        assert client.put(route, json={"idle": "60"}).json() == {"idle": "60", "phase": "ready"}
        assert worker.idle_unload_s == 3600
        assert client.put(route, json={"idle": "default"}).is_success
        assert worker.idle_unload_s == settings.clone_worker_idle_unload_s
        engine.close()
        assert client.get(route).json()["phase"] == "idle"
