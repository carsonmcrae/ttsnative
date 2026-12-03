# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify safe installation and removal of the optional Qwen runtime.

Scope: Windows hardware preflight, pinned artifact metadata, offline staging and atomic activation.
Does NOT belong: Downloads against real hosts, GPU inference, or UI acceptance.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
from collections.abc import Callable
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import Mock
from urllib.parse import urlsplit

import pytest

from ltts.config import Settings
from ltts.engines import qwen_designer_artifacts as pins
from ltts.engines import qwen_designer_install as installer
from ltts.errors import EngineUnavailableError
from ltts.jobs import JobCanceledError
from ltts.modelstore.store import Artifact, ArtifactFile, ModelDamagedError, ModelStore

FIXTURES = {
    "design": b"design weights",
    "base": b"base weights",
    "tokenizer": b"shared tokenizer data",
    "build": b"optional build package",
}


class Job:
    canceled = False

    def __init__(self) -> None:
        self.progress: list[tuple[float, str]] = []

    def check(self) -> None:
        if self.canceled:
            raise JobCanceledError

    def update(self, ratio: float, message: str, *, force: bool = False) -> None:
        self.progress.append((ratio, message))


def test_model_and_runtime_pins_match_installed_layout_and_exact_hash_requirements() -> None:
    checksums = {
        "VoiceDesign": "391e8db219f292c515297cdceeb43e4eae67cdde35fa57e79a6a8a532fca0522",
        "Base": "180b3b10eb1c9f1b4db7806d5475bae3071c0243c299d49926bab1da3b6946f6",
    }
    assert set(pins.MODELS) == set(checksums)
    speech_tokenizers = []
    for name, artifact in pins.MODELS.items():
        assert artifact.engine == pins.ENGINE_ID and artifact.license == "Apache-2.0"
        files = {item.name: item for item in artifact.files}
        assert files["model.safetensors"].sha256 == checksums[name]
        assert {"config.json", "tokenizer_config.json", "speech_tokenizer/config.json"} <= files.keys()
        speech_tokenizers.append(files[pins.TOKENIZER_WEIGHTS].sha256)
        for item in artifact.files:
            assert urlsplit(item.url).scheme == "https" and urlsplit(item.url).hostname in pins.MODEL_HOSTS
            assert item.size > 0 and re.fullmatch("[0-9a-f]{64}", item.sha256)
    assert speech_tokenizers == ["836b7b357f5ea43e889936a3709af68dfe3751881acefe4ecf0dbd30ba571258"] * 2
    assert pins.WHEELS.files == tuple(requirement.file for requirement in pins.REQUIREMENTS)
    names: set[str] = set()
    for requirement in pins.REQUIREMENTS:
        assert requirement.name not in names
        names.add(requirement.name)
        assert (
            requirement.line() == f"{requirement.name}=={requirement.version} --hash=sha256:{requirement.file.sha256}"
        )
        assert urlsplit(requirement.file.url).scheme == "https"
        assert urlsplit(requirement.file.url).hostname in pins.WHEEL_HOSTS
        assert re.fullmatch("[0-9a-f]{64}", requirement.file.sha256)
    assert {"torch", "qwen-tts", *pins.BUILD_REQUIREMENTS} <= names
    assert 0 < pins.DOWNLOAD_BYTES < pins.STAGING_BYTES


def gpu(
    vendor: str = "NVIDIA", cc: tuple[int, int] | None = (8, 6), driver: int | None = 621, memory: int | None = 10240
) -> SimpleNamespace:
    return SimpleNamespace(vendor=vendor, cuda_compute_capability=cc, nvidia_driver_major=driver, memory_mb=memory)


@pytest.mark.parametrize(
    ("system", "machine", "s_mode", "devices", "message"),
    [
        ("Linux", "amd64", False, (gpu(),), "Windows x64"),
        ("Windows", "arm64", False, (gpu(),), "Windows x64"),
        ("Windows", "amd64", True, (gpu(),), "S mode"),
        ("Windows", "amd64", False, (gpu(vendor="AMD"),), "Ampere"),
        ("Windows", "amd64", False, (gpu(cc=(7, 5)),), "Ampere"),
        ("Windows", "x86_64", False, (gpu(driver=559),), "Ampere"),
        ("Windows", "amd64", False, (gpu(memory=4096),), "Ampere"),
        ("Windows", "amd64", False, (gpu(cc=(7, 5)), gpu()), ""),
        ("Windows", "amd64", False, (gpu(cc=None), gpu()), ""),
        ("Windows", "amd64", False, (gpu(driver=None), gpu(cc=(7, 5))), "could not verify"),
        ("Windows", "amd64", False, (gpu(cc=None),), "could not verify"),
        ("Windows", "amd64", False, (gpu(driver=None),), "could not verify"),
        ("Windows", "amd64", False, (gpu(memory=None),), "could not verify"),
        ("Windows", "amd64", False, (gpu(cc=None, driver=None, memory=None),), "could not verify"),
    ],
)
def test_windows_cuda_hardware_requirements(
    monkeypatch: pytest.MonkeyPatch,
    system: str,
    machine: str,
    s_mode: bool,
    devices: tuple[SimpleNamespace, ...],
    message: str,
) -> None:
    monkeypatch.setattr(installer.platform, "system", lambda: system)
    monkeypatch.setattr(installer.platform, "machine", lambda: machine)
    monkeypatch.setattr(installer, "install_blocker", lambda: "Restricted" if s_mode else None)
    monkeypatch.setattr(installer, "detect_gpus", lambda: devices)
    blocker = installer._compatible()
    assert (message in blocker) if message and blocker is not None else (not message and blocker is None)


def test_unknown_gpu_is_rejected_before_preparing_any_download(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(installer.platform, "system", lambda: "Windows")
    monkeypatch.setattr(installer.platform, "machine", lambda: "amd64")
    monkeypatch.setattr(installer, "install_blocker", lambda: None)
    monkeypatch.setattr(installer, "detect_gpus", lambda: (gpu(memory=None),))
    uv = Mock(return_value="verified-uv.exe")
    monkeypatch.setattr(installer, "find_uv", uv)
    engine = installer.QwenDesignerPack(settings)
    with pytest.raises(EngineUnavailableError, match="Update or reinstall the NVIDIA driver") as failure:
        engine.install(Job())
    assert failure.value.code == "accelerator_unavailable"
    assert not engine.root.exists()
    uv.assert_not_called()


def fixture_file(name: str, key: str, host: str = "huggingface.co") -> ArtifactFile:
    data = FIXTURES[key]
    return ArtifactFile(name, f"https://{host}/{key}", len(data), hashlib.sha256(data).hexdigest())


@pytest.fixture
def pack(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    tokenizer = fixture_file(pins.TOKENIZER_WEIGHTS, "tokenizer")
    models = {
        model: Artifact(
            model, pins.ENGINE_ID, model, "", "Apache-2.0", (fixture_file("model.safetensors", key), tokenizer)
        )
        for model, key in (("VoiceDesign", "design"), ("Base", "base"))
    }
    monkeypatch.setattr(installer, "MODELS", models)
    monkeypatch.setattr(
        installer, "MODEL_DOWNLOAD_BYTES", sum(len(FIXTURES[key]) for key in ("design", "base", "tokenizer"))
    )
    build = fixture_file("wheel-fixture.whl", "build", "files.pythonhosted.org")
    wheel = Artifact("windows-runtime", pins.ENGINE_ID, "fixture", "", "fixture", (build,))
    monkeypatch.setattr(installer, "WHEELS", wheel)
    build_packages = ("packaging", "setuptools", "wheel")
    monkeypatch.setattr(
        installer, "REQUIREMENTS", tuple(pins.Requirement(name, "1.0", build) for name in build_packages)
    )
    monkeypatch.setattr(installer, "STAGING_BYTES", 64)
    monkeypatch.setattr(installer, "_compatible", lambda: None)
    monkeypatch.setattr(installer, "find_uv", lambda: "verified-uv.exe")
    stages: list[tuple[list[str], dict[str, str]]] = []
    downloads: list[str] = []

    def fetch(
        store: ModelStore,
        file: ArtifactFile,
        folder: Path,
        progress: Callable[[int], None],
        canceled: Callable[[], bool],
    ) -> None:
        assert not canceled()
        store._check_url(file.url)
        key = urlsplit(file.url).path[1:]
        (folder / file.name).write_bytes(FIXTURES[key])
        downloads.append(key)
        progress(file.size)

    def run(argv: list[str], env: dict[str, str], cwd: Path, context: Job, _message: str) -> None:
        context.check()
        assert cwd.is_dir()
        stages.append((argv, dict(env)))
        if "venv" in argv:
            python = Path(argv[-1]) / "Scripts/python.exe"
            python.parent.mkdir(parents=True)
            python.write_bytes(b"isolated fixture python")
        if "-r" in argv or "sync" in argv:
            lock = Path(argv[-1]).read_text(encoding="utf-8")
            assert lock.splitlines() == [f"{name}==1.0 --hash=sha256:{build.sha256}" for name in build_packages]

    def prepare(_app_runtime: Path, candidate: Path) -> Path:
        runtime = candidate / "verified-cpp"
        runtime.mkdir()
        (runtime / "msvcp140.dll").write_bytes(b"fixture runtime")
        return runtime

    monkeypatch.setattr(ModelStore, "_download_with_retry", fetch)
    monkeypatch.setattr(installer, "_run", run)
    monkeypatch.setattr(installer, "prepare_vc_runtime", prepare)
    return SimpleNamespace(engine=installer.QwenDesignerPack(settings), stages=stages, downloads=downloads, run=run)


def test_pack_stages_verified_downloads_once_and_installs_from_the_offline_wheelhouse(
    pack: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine = pack.engine
    job = Job()
    monkeypatch.setenv("UV_EXTRA_TEST", "ignore")
    monkeypatch.setenv("LTTS_VC_RUNTIME_DIR", str(engine.root / "untrusted"))
    assert engine.runtime() is None and not engine.needs_repair()
    assert engine.install(job) == {"engine": pins.ENGINE_ID}
    active = engine.runtime()
    assert active.is_dir() and not engine.update_available()
    assert engine.installed_bytes() > 0 and not engine.needs_repair()
    assert pack.downloads == ["design", "tokenizer", "base", "build"]
    assert (active / "models/Base" / pins.TOKENIZER_WEIGHTS).read_bytes() == FIXTURES["tokenizer"]
    assert len(pack.stages) == 4
    venv, build, sync, probe = pack.stages
    assert venv[0][:6] == [
        "verified-uv.exe",
        "--no-config",
        "venv",
        "--managed-python",
        "--python",
        pins.PYTHON_VERSION,
    ]
    for args, env in (build, sync):
        assert {"--offline", "--no-index", "--require-hashes", "--find-links"} <= set(args)
        assert args[args.index("--python") + 1] == str(active / "runtime/Scripts/python.exe")
        assert "UV_EXTRA_TEST" not in env
    assert "--no-build-isolation" in sync[0] and "--no-deps" in build[0]
    assert probe[0] == [
        str(active / "runtime/Scripts/python.exe"),
        "-I",
        "-X",
        "utf8",
        str(installer._WORKER),
        "--probe",
    ]
    assert all(probe[1][key] == "1" for key in ("HF_HUB_OFFLINE", "TRANSFORMERS_OFFLINE", "HF_HUB_DISABLE_TELEMETRY"))
    assert probe[1]["LTTS_VC_RUNTIME_DIR"] == str(active / "verified-cpp")
    assert not Path(probe[1]["HF_HOME"]).exists() and not list(engine.root.glob("*.pending"))
    assert job.progress[-1][0] == 0.98
    assert engine.install(job) == {"engine": pins.ENGINE_ID} and len(pack.downloads) == 4


@pytest.mark.parametrize("error", ["platform", "missing-uv", "offline-install", "canceled", "cpp-runtime"])
def test_failure_during_staged_update_preserves_the_previous_runtime(
    pack: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, error: str
) -> None:
    engine = pack.engine
    engine.install(Job())
    before = engine.runtime()
    monkeypatch.setattr(installer, "PACK_REVISION", "new")
    assert engine.update_available() and engine.runtime() is None
    previous_marker = engine._marker.read_bytes()

    def run(argv: list[str], *args: Any) -> None:
        if "sync" in argv:
            if error == "canceled":
                raise JobCanceledError
            raise EngineUnavailableError("Could not install local fixture.")
        pack.run(argv, *args)

    if error == "platform":
        monkeypatch.setattr(installer, "_compatible", lambda: "GPU blocked")
    elif error == "missing-uv":
        monkeypatch.setattr(installer, "find_uv", lambda: None)
    elif error == "cpp-runtime":
        unavailable = EngineUnavailableError("Fixture runtime copy failed.", code="engine_runtime_damaged")
        monkeypatch.setattr(installer, "prepare_vc_runtime", Mock(side_effect=unavailable))
    else:
        monkeypatch.setattr(installer, "_run", run)
    expected = JobCanceledError if error == "canceled" else EngineUnavailableError
    with pytest.raises(expected):
        engine.install(Job())
    assert engine.runtime() is None and engine.needs_repair()
    assert engine.update_available()
    assert engine._marker.read_bytes() == previous_marker
    assert list(engine.root.glob("runtime-*")) == [before]
    assert not list(engine.root.glob("*.pending"))


@pytest.mark.parametrize(
    ("model", "extra"),
    [
        ("VoiceDesign", "model.safetensors.index.json"),
        ("Base", "model.safetensors.index.json"),
        ("Base", "speech_tokenizer/unexpected.json"),
        ("VoiceDesign", "unexpected"),
    ],
)
def test_pack_refuses_unpinned_model_entries_before_use(pack: SimpleNamespace, model: str, extra: str) -> None:
    engine = pack.engine
    engine.install(Job())
    active = engine.runtime()
    entry = active / "models" / model / extra
    if entry.suffix:
        entry.write_text("{}", encoding="utf-8")
    else:
        entry.mkdir()
    assert engine.runtime() is None and engine.needs_repair()
    with pytest.raises(EngineUnavailableError, match="unexpected files or links"):
        engine.verify(active, model)
    engine.install(Job())
    assert engine.runtime() is not None and engine.runtime() != active


@pytest.mark.parametrize("repair_first", [False, True])
def test_same_size_change_is_rehashed_before_a_new_model_load(pack: SimpleNamespace, repair_first: bool) -> None:
    engine = pack.engine
    engine.install(Job())
    active = engine.runtime()
    engine.verify(active, "Base")
    model = active / "models/Base/model.safetensors"
    original = model.stat()
    model.write_bytes(b"x" * original.st_size)
    os.utime(model, ns=(original.st_atime_ns, original.st_mtime_ns))
    assert engine.runtime() == active  # The fast query is allowed to reuse the metadata cache.
    if repair_first:
        engine.install(Job())
        assert engine.runtime() not in (None, active) and not active.exists()
    else:
        with pytest.raises(ModelDamagedError, match="SHA-256"):
            engine.verify(active, "Base")
        assert engine.runtime() is None


def test_pack_recognizes_only_current_pin_fingerprints_across_checkout_line_endings(pack: SimpleNamespace) -> None:
    engine = pack.engine
    engine.install(Job())
    active = engine.runtime()
    marker = json.loads(engine._marker.read_bytes())
    models = (pins.ASSETS / "models.json").read_bytes().replace(b"\r\n", b"\n")
    runtime = (pins.ASSETS / "windows-runtime.json").read_bytes().replace(b"\r\n", b"\n")
    python = pins.PYTHON_VERSION.encode()
    assert marker["revision"] == hashlib.sha256(python + models + runtime).hexdigest()
    for model_eol, runtime_eol in [(b"\n", b"\r\n"), (b"\r\n", b"\n"), (b"\r\n", b"\r\n")]:
        revision = hashlib.sha256(python + models.replace(b"\n", model_eol) + runtime.replace(b"\n", runtime_eol))
        engine._marker.write_text(json.dumps({**marker, "revision": revision.hexdigest()}), encoding="utf-8")
        assert engine.runtime() == active and not engine.update_available()
    different_pins = runtime.replace(b'"torch"', b'"fixture-torch"', 1)
    stale = hashlib.sha256(python + models + different_pins).hexdigest()
    for revision in (stale, None, [marker["revision"]], {"digest": marker["revision"]}):
        engine._marker.write_text(json.dumps({**marker, "revision": revision}), encoding="utf-8")
        assert engine.runtime() is None and engine.update_available()


@pytest.mark.parametrize("relative", ["models/Base/speech_tokenizer", "runtime/Scripts/python.exe"])
def test_pack_refuses_incomplete_runtime_layout(pack: SimpleNamespace, relative: str) -> None:
    engine = pack.engine
    engine.install(Job())
    active = engine.runtime()
    missing = active / relative
    missing.rename(active / "missing-fixture")
    assert engine.runtime() is None and engine.needs_repair()


@pytest.mark.parametrize("relative", ["models", "models/Base/speech_tokenizer", "models/Base/model.safetensors"])
def test_pack_refuses_linked_model_locations(
    pack: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, relative: str
) -> None:
    engine = pack.engine
    engine.install(Job())
    active = engine.runtime()
    is_linked = installer._linked
    monkeypatch.setattr(installer, "_linked", lambda path: path == active / relative or is_linked(path))
    assert engine.runtime() is None and engine.needs_repair()
    with pytest.raises(EngineUnavailableError, match="unexpected files or links"):
        engine.verify(active, "Base")


@pytest.mark.parametrize("relative", [".", "active.json", "runtime/Scripts", "runtime/Scripts/python.exe"])
def test_pack_refuses_linked_activation_and_runtime_paths(
    pack: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, relative: str
) -> None:
    engine = pack.engine
    engine.install(Job())
    active = engine.runtime()
    target = (engine.root if relative in (".", "active.json") else active) / relative
    original = installer._linked
    monkeypatch.setattr(installer, "_linked", lambda path: path == target or original(path))
    assert engine.runtime() is None
    if relative == ".":
        with pytest.raises(EngineUnavailableError, match="installation folder is a link"):
            engine.install(Job())
        with pytest.raises(EngineUnavailableError, match="installation folder is a link"):
            engine.uninstall()


def test_older_activation_marker_cannot_reactivate_a_pack_after_repair(
    pack: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    engine = pack.engine
    engine.install(Job())
    old_runtime = engine.runtime()
    old_marker = engine._marker.read_bytes()
    remove = engine._remove
    # Simulate an interrupted cleanup or a filesystem recovery that retained the old generation.
    monkeypatch.setattr(engine, "_remove", lambda path: None if path == old_runtime else remove(path))
    monkeypatch.setattr(installer, "PACK_REVISION", "new-lock")
    engine.install(Job())
    newer_runtime = engine.runtime()
    assert newer_runtime != old_runtime and old_runtime.is_dir()
    engine._marker.write_bytes(old_marker)
    assert engine.runtime() is None and engine.needs_repair() and engine.update_available()
    assert newer_runtime.is_dir()


def test_pack_detects_corrupt_weights_repairs_atomically_and_preserves_unrelated_files(pack: SimpleNamespace) -> None:
    engine = pack.engine
    engine.install(Job())
    previous = engine.runtime()
    weights = previous / "models/VoiceDesign/model.safetensors"
    last_modified = weights.stat()
    weights.write_bytes(b"x" * last_modified.st_size)
    os.utime(weights, ns=(last_modified.st_atime_ns, last_modified.st_mtime_ns + 1_000_000_000))
    with pytest.raises(ModelDamagedError):
        engine.verify(previous, "VoiceDesign")
    assert engine.needs_repair() and engine.runtime() is None
    engine.install(Job())
    replaced = engine.runtime()
    assert replaced.is_dir() and replaced != previous and not previous.exists()
    engine.verify(replaced, "VoiceDesign")
    weights = replaced / "models/Base/model.safetensors"
    weights.unlink()
    with pytest.raises(EngineUnavailableError, match="needs to be reinstalled"):
        engine.verify(replaced, "Base")
    companion = engine.root / "keep.txt"
    companion.write_text("owned outside the pack", encoding="utf-8")
    engine.uninstall()
    assert not replaced.exists() and engine.runtime() is None and engine.installed_bytes() == 0
    assert companion.read_text(encoding="utf-8") == "owned outside the pack"


def test_invalid_activation_marker_cannot_remove_unrelated_paths(pack: SimpleNamespace, tmp_path: Path) -> None:
    engine = pack.engine
    outside = tmp_path / "outside"
    outside.mkdir()
    engine.root.mkdir(parents=True)
    engine._marker.write_text(json.dumps({"folder": "../outside", "installedBytes": -1}), encoding="utf-8")
    assert engine.runtime() is None and engine.needs_repair() and engine.installed_bytes() == 0
    engine._remove(outside)
    engine.uninstall()
    assert outside.is_dir() and not engine._marker.exists()


@pytest.mark.parametrize("status", ["success", "failure", "cancel"])
def test_runtime_subprocess_polls_cancel_and_protects_output(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, status: str
) -> None:
    job = Job()
    process = Mock()
    process.wait.side_effect = [subprocess.TimeoutExpired("fixed.exe", 0.5), 0 if status == "success" else 1]
    process.poll.return_value = None if status == "cancel" else 0
    launcher = Mock(return_value=nullcontext(process))
    monkeypatch.setattr(installer.subprocess, "Popen", launcher)
    job.canceled = status == "cancel"
    if status == "success":
        installer._run(["fixed.exe"], {}, tmp_path, job, "Fixture failed.")
        assert process.wait.call_count == 2
    else:
        expected = JobCanceledError if status == "cancel" else EngineUnavailableError
        with pytest.raises(expected):
            installer._run(["fixed.exe"], {}, tmp_path, job, "Fixture failed.")
    assert process.kill.call_count == (1 if status == "cancel" else 0)
    assert all(launcher.call_args.kwargs[key] == subprocess.DEVNULL for key in ("stdin", "stdout", "stderr"))
