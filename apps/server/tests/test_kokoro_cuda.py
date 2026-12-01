# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify the optional Kokoro CUDA runtime lifecycle.
Scope: Pinned archives, worker calls, installation and diagnostics with test fixtures.
Does NOT belong: Downloading or installing real GPU libraries.

The optional runtime's isolation, confirmation and recovery with a small offline wheel fixture."""

from __future__ import annotations

import hashlib
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import Mock
from zipfile import BadZipFile, ZipFile, ZipInfo

import httpx
import numpy as np
import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request

from conftest import wait_job
from ltts import hardware
from ltts.app import create_app
from ltts.config import Settings
from ltts.container import Services, build_services
from ltts.engines import kokoro_cuda_pack
from ltts.engines.base import VoiceSpec
from ltts.engines.kokoro import KokoroEngine
from ltts.engines.kokoro_cuda import CUDA, KokoroCuda
from ltts.engines.kokoro_cuda_pack import KokoroCudaPack
from ltts.engines.kokoro_cuda_pins import CUDA_WHEELS, PACK_VERSION
from ltts.engines.router import _require_host
from ltts.engines.worker_client import WorkerClient, WorkerError
from ltts.errors import ConflictError, EngineUnavailableError, ForbiddenError
from ltts.hardware import GpuInfo
from ltts.jobs import JobCanceledError
from ltts.lan.policy import refused_remotely
from ltts.modelstore.store import Artifact, ArtifactFile, ModelStore

ROUTE = "/api/engines/kokoro/accelerator"


class Context:
    canceled = False

    def check(self) -> None:
        if self.canceled:
            raise JobCanceledError

    def update(self, *_args: Any, **_kwargs: Any) -> None:
        return


@pytest.fixture
def pack(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> KokoroCudaPack:
    wheel = tmp_path / "runtime.whl"
    with ZipFile(wheel, "w") as archive:
        archive.writestr("onnxruntime/provider.dll", b"fixture")
    payload = wheel.read_bytes()
    sha256 = hashlib.sha256(payload).hexdigest()
    wheel_file = ArtifactFile(wheel.name, "https://files.pythonhosted.org/runtime.whl", len(payload), sha256)
    monkeypatch.setattr(
        kokoro_cuda_pack,
        "CUDA_WHEELS",
        Artifact(PACK_VERSION, "kokoro", "fixture", wheel_file.url, "MIT", (wheel_file,)),
    )
    monkeypatch.setattr(kokoro_cuda_pack, "DISK_BYTES", 7)
    monkeypatch.setattr(kokoro_cuda_pack, "_WORKING_BYTES", 1000)
    monkeypatch.setattr(kokoro_cuda_pack, "_blocker", lambda: None)

    def store(path: Path, *, reserve_mb: int) -> ModelStore:
        transport = httpx.MockTransport(lambda _request: httpx.Response(200, content=payload))
        return ModelStore(path, reserve_mb=reserve_mb, client_factory=lambda: httpx.Client(transport=transport))

    monkeypatch.setattr(kokoro_cuda_pack, "ModelStore", store)
    return KokoroCudaPack(tmp_path / "pack", reserve_mb=0)


def test_pack_publishes_after_real_verification_and_removes_only_the_runtime(pack: KokoroCudaPack) -> None:
    assert pack.info().status == "available"
    model = pack.root.parent / "kokoro-v1.0.onnx"
    model.write_bytes(b"model")

    def qualify(path: Path) -> None:
        assert (path / "onnxruntime" / "provider.dll").read_bytes() == b"fixture"
        assert pack.runtime() is None

    pack.install(Context(), qualify, pack.publish)  # type: ignore[arg-type]
    runtime = pack.runtime()
    assert runtime and pack.info().status == "installed"
    pack.uninstall()
    assert pack.runtime() is None and not runtime.exists() and model.read_bytes() == b"model"


def test_interrupted_repair_preserves_the_existing_runtime(pack: KokoroCudaPack, tmp_path: Path) -> None:
    old = tmp_path / "old"
    (old / "onnxruntime").mkdir(parents=True)
    pack.root.mkdir()
    pack.publish(old)
    runtime = pack.runtime()
    context = Context()

    def cancel(_path: Path) -> None:
        context.canceled = True

    with pytest.raises(JobCanceledError):
        pack.install(context, cancel, pack.publish)  # type: ignore[arg-type]
    assert pack.runtime() == runtime
    assert not list(pack.root.glob("install-*"))


@pytest.mark.parametrize("name", ["../escape", "d/../../escape", "C:/absolute", "dir\\alternate", "dir/trailing."])
def test_unpacked_paths_stay_in_the_stage(name: str) -> None:
    with pytest.raises(BadZipFile):
        kokoro_cuda_pack._member_path(ZipInfo(name))


@pytest.mark.parametrize(
    "platform,machine,version,s_mode,vendors,reason",
    [
        ("linux", "amd64", (3, 12), None, ["NVIDIA"], "Windows x64"),
        ("win32", "arm64", (3, 12), None, ["NVIDIA"], "Windows x64"),
        ("win32", "AMD64", (3, 11), None, ["NVIDIA"], "Python 3.12"),
        ("win32", "AMD64", (3, 12), "blocked", ["NVIDIA"], "S mode"),
        ("win32", "AMD64", (3, 12), None, ["AMD"], "NVIDIA GPU"),
        ("win32", "AMD64", (3, 12), None, ["AMD", "NVIDIA"], None),
    ],
)
def test_platform_prerequisites(
    platform: str,
    machine: str,
    version: tuple[int, int],
    s_mode: str | None,
    vendors: list[str],
    reason: str | None,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(kokoro_cuda_pack, "sys", SimpleNamespace(platform=platform, version_info=version))
    monkeypatch.setattr(kokoro_cuda_pack, "platform", SimpleNamespace(machine=lambda: machine))
    monkeypatch.setattr(kokoro_cuda_pack, "install_blocker", lambda: s_mode)
    monkeypatch.setattr(
        kokoro_cuda_pack, "detect_gpus", lambda: [GpuInfo(vendor=v, name=v, memory_mb=None) for v in vendors]
    )
    blocker = kokoro_cuda_pack._blocker()
    if reason:
        assert blocker and reason in blocker
    else:
        assert blocker is None


@pytest.mark.parametrize(
    "devices,reason",
    [
        (["621.40, 6.1"], "compute capability 7.5"),
        (["621.40, 7.0"], "compute capability 7.5"),
        (["579.99, 8.6"], "driver to version 580"),
        (["579.99, [N/A]"], "driver to version 580"),
        (["[N/A], 5.2"], "compute capability 7.5"),
        (["621.40, 6.1", "579.99, 8.6"], "and an NVIDIA driver"),
        (["621.40, 6.1", "621.40, 8.6"], None),
        (["621.40, 6.1", "[N/A], [N/A]"], None),
        (["580.0, 7.5"], None),
        (["621.40, 12.0"], None),
        (["579.invalid, bad"], None),
    ],
)
def test_nvidia_preflight_blocks_only_when_every_detected_device_has_a_known_incompatibility(
    devices: list[str], reason: str | None, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(kokoro_cuda_pack, "sys", SimpleNamespace(platform="win32", version_info=(3, 12)))
    monkeypatch.setattr(kokoro_cuda_pack, "platform", SimpleNamespace(machine=lambda: "AMD64"))
    monkeypatch.setattr(kokoro_cuda_pack, "install_blocker", lambda: None)
    profiles = [hardware._nvidia_adapter(f"fixture, 6144, 4096, {device}") for device in devices]
    monkeypatch.setattr(kokoro_cuda_pack, "detect_gpus", lambda: profiles)
    pack = KokoroCudaPack(tmp_path / "accelerator", 0)
    info = pack.info()
    if reason is None:
        assert info.status == "available" and info.blocked_reason is None
    else:
        assert info.status == "blocked" and info.blocked_reason and reason in info.blocked_reason
        with pytest.raises(EngineUnavailableError, match=reason):
            pack.install(Context(), Mock(), Mock())  # type: ignore[arg-type]
        assert not pack.root.exists()  # no working files or downloads created


def test_damaged_marker_runtime_and_blocked_install(pack: KokoroCudaPack, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(kokoro_cuda_pack, "_blocker", lambda: "unsupported host")
    assert pack.info().status == "blocked"
    with pytest.raises(EngineUnavailableError, match="unsupported host"):
        pack.install(Context(), Mock(), Mock())  # type: ignore[arg-type]
    pack.root.mkdir()
    for name in ("obsolete", "runtime-" + "0" * 32):
        pack._marker.write_text(f"{PACK_VERSION}\n{name}\n", encoding="ascii")
        assert pack.info().status == "needs_repair" and pack.runtime() is None


def test_repair_publishes_atomically_and_cleans_old_runtime(
    pack: KokoroCudaPack, monkeypatch: pytest.MonkeyPatch
) -> None:
    def new_runtime(name: str) -> Path:
        path = pack.root.parent / name
        (path / "onnxruntime").mkdir(parents=True)
        return path

    pack.root.mkdir()
    pack.publish(new_runtime("first"))
    original = pack.runtime()
    assert original
    with monkeypatch.context() as mp:
        mp.setattr(Path, "replace", Mock(side_effect=PermissionError))
        with pytest.raises(PermissionError):
            pack.publish(new_runtime("second"))
    assert pack.runtime() == original
    assert list(pack.root.glob("runtime-*")) == [original]
    pack.publish(new_runtime("third"))
    current = pack.runtime()
    assert current and current != original and not original.exists()
    with monkeypatch.context() as mp:
        mp.setattr(kokoro_cuda_pack.shutil, "rmtree", Mock(side_effect=PermissionError))
        pack.uninstall()
    assert pack.runtime() is None and current.exists()
    kokoro_cuda_pack._remove_runtime(None)


@pytest.mark.parametrize("size,expected", [(8, "wrong unpacked size"), (6, "exceeds its pinned size")])
def test_unpacked_size_must_match_manifest(
    pack: KokoroCudaPack, monkeypatch: pytest.MonkeyPatch, size: int, expected: str
) -> None:
    wheel = pack.root.parent / "runtime.whl"
    with ZipFile(wheel, "w") as archive:
        archive.mkdir("onnxruntime")
        archive.writestr("onnxruntime/test.dll", b"fixture")
    monkeypatch.setattr(kokoro_cuda_pack, "DISK_BYTES", size)
    with pytest.raises(BadZipFile, match=expected):
        kokoro_cuda_pack._unpack(pack.root, wheel.parent, Context())  # type: ignore[arg-type]


def test_cuda_engine_loads_once_and_releases_on_removal(
    settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = ModelStore(settings.resolved_models_dir, reserve_mb=0)
    engine = KokoroEngine(store, settings)
    cuda = engine._accelerator()
    with pytest.raises(EngineUnavailableError, match="Install the Kokoro model"):
        engine.install_accelerator(Context())  # type: ignore[arg-type]
    monkeypatch.setattr(store, "is_installed", lambda _: True)
    monkeypatch.setattr(cuda._pack, "runtime", lambda: tmp_path)
    monkeypatch.setattr(WorkerClient, "running", property(lambda _: True))
    monkeypatch.setattr(WorkerClient, "stop", lambda _: None)
    operations = []

    def call(worker: WorkerClient, op: str, timeout_s: float, **fields: Any) -> dict[str, Any]:
        operations.append(op)
        if op == "load":
            assert Path(fields["model"]).name == "kokoro-v1.0.onnx" and Path(fields["voices"]).name == "voices-v1.0.bin"
            assert worker._argv[-2:] == ["ltts.engines.kokoro_cuda_worker", str(tmp_path)]
            assert worker._env["ORT_DISABLE_TELEMETRY"] == "1"
            return {"provider": CUDA, "cudaKernels": 1}
        assert fields["text"] == "Hello." and fields["key"] == "af_heart"
        np.save(fields["output"], np.array([0.2], dtype=np.float32))
        return {"sampleRate": 24_000, "wordTimes": [[0, 1]]}

    monkeypatch.setattr(WorkerClient, "call", call)
    assert cuda.prefers_cuda()
    engine.warm_up()
    cuda._qualify(tmp_path)
    for _ in range(2):
        clip = engine.synthesize("Hello.", VoiceSpec("af_heart"), 1.0)
        assert clip.sample_rate == 24_000 and clip.word_times == ((0, 1),)
    assert operations == ["load", "load", "synthesize", "synthesize"]
    performance = engine.info().performance
    assert performance and performance.initialized_device == performance.last_inference_device == "cuda"
    assert not list(settings.path("tmp").glob("*.npy"))
    engine.uninstall_accelerator()
    assert cuda._worker is None and engine._inference_device is None


def test_invalid_provider_or_output_is_never_reported_as_gpu_speech(
    settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cuda = KokoroCuda(settings, ModelStore(settings.resolved_models_dir, reserve_mb=0), "kokoro-v1.0")
    worker = Mock(loaded=None, running=True)
    worker.loaded_for_call.return_value = None
    monkeypatch.setattr(cuda, "_new_worker", lambda _: worker)
    monkeypatch.setattr(cuda._pack, "runtime", lambda: tmp_path)
    for reply in ({"provider": "CPUExecutionProvider"}, {"provider": CUDA, "cudaKernels": 0}):
        worker.call.return_value = reply
        with pytest.raises(EngineUnavailableError, match="could not use NVIDIA"):
            cuda._qualify(tmp_path)
    worker.loaded_for_call.return_value = {"provider": CUDA, "cudaKernels": 1}

    def invalid_audio(_op: str, _timeout: float, **fields: Any) -> dict[str, Any]:
        np.save(fields["output"], [np.nan])
        return {"sampleRate": 24_000, "wordTimes": []}

    worker.call.side_effect = invalid_audio
    cuda.select("cuda")
    with pytest.raises(EngineUnavailableError, match="could not use NVIDIA"):
        cuda.synthesize("Hello.", VoiceSpec("af_heart"), 1.0)
    status = cuda.info(None, None)
    assert (
        status.diagnostic_code == "synthesis_invalid_audio"
        and status.notice
        and "could not use NVIDIA" in status.notice
    )
    assert not list(settings.path("tmp").glob("*.npy"))


def test_force_cuda_and_automatic_fallback_are_distinct(
    settings: Settings, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cuda = KokoroCuda(settings, ModelStore(tmp_path / "models", reserve_mb=0), "kokoro-v1.0")
    runtime = tmp_path / "runtime"
    monkeypatch.setattr(cuda._pack, "runtime", lambda: runtime)
    failures = []

    def fail(path: Path) -> Any:
        failures.append(path)
        raise WorkerError("known simulated driver failure")

    monkeypatch.setattr(cuda, "_new_worker", fail)
    for _ in range(2):
        assert cuda.synthesize("Test.", VoiceSpec("af_heart"), 1.0) is None
    assert failures == [runtime]
    assert cuda.info("cpu", "cpu").diagnostic_code == "engine_worker_failed"
    cuda.select("cuda")
    for _ in range(2):
        with pytest.raises(EngineUnavailableError, match="could not use NVIDIA"):
            cuda.synthesize("Test.", VoiceSpec("af_heart"), 1.0)
    assert failures == [runtime, runtime]
    reconstructed = KokoroCuda(settings, cuda._store, "kokoro-v1.0")
    with pytest.raises(EngineUnavailableError, match="Install the optional"):
        reconstructed.synthesize("Test.", VoiceSpec("af_heart"), 1.0)


def test_accelerator_management_requires_host_or_current_runtime_support(services: Services) -> None:
    for address in (None, ("192.0.2.25", 42000)):
        with pytest.raises(ForbiddenError, match="computer running TTSNative"):
            _require_host(Request({"type": "http", "client": address}), services)
    with pytest.raises(ConflictError, match="fixed processing device"):
        services.engines.set_preference("kokoro", "cuda")
    with pytest.raises(ConflictError, match="no optional runtime"):
        services.engines.uninstall_accelerator()


def test_device_and_runtime_changes_respect_busy_or_blocked_installation(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    services = build_services(settings)
    monkeypatch.setattr(services.jobs, "find_active", lambda *_: SimpleNamespace(id="existing"))
    with pytest.raises(ConflictError, match="installation job finishes"):
        services.engines.set_preference("kokoro", "cpu")
    with pytest.raises(ConflictError, match="cancel it first"):
        services.engines.uninstall_accelerator()
    monkeypatch.setattr(services.jobs, "find_active", lambda *_: None)
    monkeypatch.setattr(kokoro_cuda_pack, "_blocker", lambda: "GPU unavailable")
    with pytest.raises(EngineUnavailableError, match="GPU unavailable"):
        services.engines.install_accelerator(CUDA_WHEELS.total_bytes)


def test_download_requires_the_current_exact_byte_count(settings: Settings) -> None:
    app = create_app(settings, services=build_services(settings))
    with TestClient(app, headers={"X-LTTS-Client": "web"}) as client:
        assert client.post(ROUTE, json={"confirmedBytes": "1351072800"}).status_code == 422
        response = client.post(ROUTE, json={"confirmedBytes": CUDA_WHEELS.total_bytes - 1})
        assert response.status_code == 409 and response.json()["error"]["code"] == "download_consent"
        assert client.delete(ROUTE).status_code == 204
    assert refused_remotely("POST", ROUTE) and refused_remotely("DELETE", ROUTE)
    assert CUDA_WHEELS.total_bytes == 1_351_072_800


def test_confirmed_job_installs_and_removal_restores_cpu_preferences(
    settings: Settings, pack: KokoroCudaPack, monkeypatch: pytest.MonkeyPatch
) -> None:
    store = ModelStore(settings.resolved_models_dir, reserve_mb=0)
    monkeypatch.setattr(store, "is_installed", lambda _artifact: True)
    engine = KokoroEngine(store, settings)
    assert engine._cuda is not None
    engine._cuda._pack = pack
    monkeypatch.setattr(engine._cuda, "_qualify", lambda _runtime: None)
    services = build_services(settings, engine_factory=lambda *_: [engine])
    app = create_app(settings, services=services)
    with TestClient(app, headers={"X-LTTS-Client": "web"}) as client:
        response = client.post(ROUTE, json={"confirmedBytes": pack.info().download_bytes})
        assert response.status_code == 202
        job = wait_job(client, response.json()["id"])
        assert job["status"] == "succeeded" and pack.runtime() is not None
        engine.set_preference("cuda")
        assert client.delete(ROUTE).status_code == 204
        assert pack.runtime() is None
        performance = engine.info().performance
        assert performance and performance.preference == "auto" and engine.is_ready()
