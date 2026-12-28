# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Test capability, cancellation and validation for the host backup folder picker.

Scope: Disposable local endpoints and mocked Windows and macOS dialog results.
Does NOT belong: Interacting with a real user's local folders or desktop session.
"""

from __future__ import annotations

import ctypes
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from ltts import manuscript_backup
from ltts import manuscript_backup_paths as paths
from ltts import manuscript_backup_picker as picker
from ltts.config import Settings
from ltts.container import Services
from ltts.errors import ConflictError

_ROUTE = "/api/recovery/manuscripts"


def test_reports_and_validates_picker_without_changing_settings(
    client: TestClient, services: Services, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    selected = tmp_path / "A selected folder"
    selected.mkdir()
    monkeypatch.setattr(manuscript_backup, "can_choose_directory", lambda: True)
    monkeypatch.setattr(manuscript_backup, "choose_directory", lambda: str(selected))
    settings = client.get(_ROUTE).json()
    assert settings["canChooseDirectory"]
    assert client.post(f"{_ROUTE}/choose-directory").json() == {"directory": str(selected)}
    assert client.get(_ROUTE).json() == settings
    assert client.put(_ROUTE, json={"enabled": True, "directory": str(selected)}).is_success
    assert client.get(_ROUTE).json()["directory"] == str(selected)

    monkeypatch.setattr(manuscript_backup, "choose_directory", lambda: None)
    assert client.post(f"{_ROUTE}/choose-directory").json() == {"directory": None}
    assert client.get(_ROUTE).json()["directory"] == str(selected)
    monkeypatch.setattr(manuscript_backup, "choose_directory", lambda: str(services.settings.resolved_data_dir))
    assert client.post(f"{_ROUTE}/choose-directory").json()["error"]["code"] == "manuscript_backup_location"

    def unavailable(*_: object) -> Path:
        raise OSError("simulated lost drive")

    monkeypatch.setattr(manuscript_backup, "safe_directory", unavailable)
    assert client.post(f"{_ROUTE}/choose-directory").json()["error"]["code"] == "manuscript_backup_unavailable"


def test_unsupported_and_busy_picker(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(picker, "sys", SimpleNamespace(platform="linux"))
    with pytest.raises(ConflictError, match="unavailable"):
        picker.choose_directory()
    monkeypatch.setattr(picker, "sys", SimpleNamespace(platform="win32"))
    monkeypatch.setattr(picker.ctypes, "windll", None, raising=False)
    assert picker.can_choose_directory()
    with picker._DIALOG_LOCK, pytest.raises(ConflictError, match="already open"):
        picker.choose_directory()


@pytest.mark.skipif(sys.platform != "darwin", reason="The system script compiler ships with macOS")
def test_mac_picker_prompt_compiles_without_opening_a_window(tmp_path: Path) -> None:
    compiled = tmp_path / "picker.scpt"
    assert picker.can_choose_directory()
    subprocess.run(  # noqa: S603 - compile the fixed system prompt without displaying it
        ["/usr/bin/osacompile", "-o", str(compiled), "-e", picker._MAC_PICKER], check=True, timeout=30
    )
    assert compiled.stat().st_size > 0


def test_mac_picker_uses_only_a_fixed_prompt_and_returns_one_local_selection(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(picker, "sys", SimpleNamespace(platform="darwin"))
    access = Mock(return_value=False)
    monkeypatch.setattr(picker, "os", SimpleNamespace(access=access, X_OK=1))
    assert not picker.can_choose_directory()
    access.assert_called_once_with("/usr/bin/osascript", 1)
    access.return_value = True

    choice = '/Volumes/Second disk/Ébauches "東京"'
    run = Mock(return_value=SimpleNamespace(stdout=(choice + "/\n").encode()))
    monkeypatch.setattr(picker.subprocess, "run", run)
    assert picker.choose_directory() == choice
    run.assert_called_once_with(
        ["/usr/bin/osascript", "-e", picker._MAC_PICKER],
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=True,
        timeout=120,
    )
    assert "choose folder" in picker._MAC_PICKER
    assert "on error number -128" in picker._MAC_PICKER
    run.return_value.stdout = b"cancelled\n"
    assert picker.choose_directory() is None


@pytest.mark.parametrize(
    "failure",
    [
        FileNotFoundError("private"),
        subprocess.CalledProcessError(1, "private"),
        subprocess.TimeoutExpired("private", 120),
        b"/private/\xff\n",
        b"",
        b"private/relative\n",
        b"/private/line\nbreak/\n",
        b"/private/trailing /\n",
    ],
)
def test_mac_picker_failures_are_private_and_release_the_dialog(
    failure: Exception | bytes, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(picker, "sys", SimpleNamespace(platform="darwin"))
    monkeypatch.setattr(picker, "os", SimpleNamespace(access=lambda *_: True, X_OK=1))
    run = Mock()
    if isinstance(failure, bytes):
        run.return_value.stdout = failure
    else:
        run.side_effect = failure
    monkeypatch.setattr(picker.subprocess, "run", run)
    with pytest.raises(ConflictError, match="Enter the folder path") as error:
        picker.choose_directory()
    assert "private" not in str(error.value)
    assert not picker._DIALOG_LOCK.locked()


def test_mac_backup_location_avoids_entire_app_bundle(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(paths, "sys", SimpleNamespace(platform="darwin"))
    bundle = tmp_path / "Ápps" / "TTSNative.app"
    executable = bundle / "Contents" / "MacOS" / "TTSNative"
    desktop = Settings(
        env="test", agent_kind="desktop", agent_launcher=str(executable), data_dir=tmp_path / "db" / "data"
    )
    for target in (
        bundle.parent,
        bundle / "Contents" / "Resources" / "Backups",
        tmp_path / "A\u0301pps" / "ttsnative.APP" / "Backups",
        executable.parent / "Backups",
    ):
        with pytest.raises(ConflictError, match="outside"):
            paths.safe_directory(target, desktop, create=True)
        assert not target.exists()
    external = bundle.parent / "External backups"
    assert paths.safe_directory(external, desktop, create=True) == external

    standalone = desktop.model_copy(update={"agent_launcher": str(tmp_path / "bin" / "server")})
    with pytest.raises(ConflictError, match="outside"):
        paths.safe_directory(tmp_path / "bin" / "Backups", standalone)


def _mock_dialog(status: int, calls: list[tuple[object, ...]]) -> Any:
    def method(_instance: Any, slot: int, *_types: Any) -> Any:
        def invoke(pointer: Any, *args: Any) -> int:
            if slot == picker._GET_OPTIONS:
                args[0]._obj.value = 8
            elif slot == picker._SET_OPTIONS:
                assert args[0] == picker._FOLDER_OPTIONS | 8
            elif slot == picker._SHOW:
                return status
            elif slot == picker._GET_RESULT:
                args[0]._obj.value = 2
            elif slot == picker._GET_DISPLAY_NAME:
                assert args[0] == picker._FILESYSTEM_PATH
                args[1]._obj.value = "D:\\Manuscrits ébauchés"
            elif slot == picker._RELEASE:
                calls.append(("release", pointer.value))
            return 0

        return invoke

    return method


@pytest.mark.parametrize("status", [0, picker._CANCELLED, -1])
def test_windows_picker_preserves_flags_and_releases_native_resources(
    status: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[tuple[object, ...]] = []

    def create(clsid: Any, _outer: Any, context: int, iid: Any, target: Any) -> int:
        assert bytes(clsid._obj) == picker._OPEN_DIALOG.bytes_le
        assert bytes(iid._obj) == picker._OPEN_DIALOG_INTERFACE.bytes_le
        assert context == 1
        target._obj.value = 1
        return 0

    ole = SimpleNamespace(
        CoInitializeEx=lambda owner, flag: calls.append(("init", owner, flag)) or 0,
        CoCreateInstance=create,
        CoUninitialize=lambda: calls.append(("uninit",)),
        CoTaskMemFree=lambda pointer: calls.append(("free", pointer.value)),
    )
    monkeypatch.setattr(picker, "sys", SimpleNamespace(platform="win32"))
    monkeypatch.setattr(picker.ctypes, "windll", SimpleNamespace(ole32=ole), raising=False)
    monkeypatch.setattr(picker, "_method", _mock_dialog(status, calls))
    if status == -1:
        with pytest.raises(ConflictError, match="unavailable"):
            picker.choose_directory()
    elif status == picker._CANCELLED:
        assert picker.choose_directory() is None
    else:
        assert picker.choose_directory() == "D:\\Manuscrits ébauchés"
        assert ("free", "D:\\Manuscrits ébauchés") in calls
        assert ("release", 2) in calls
    assert calls[0] == ("init", None, 2)
    assert calls[-2:] == [("release", 1), ("uninit",)]


def test_windows_method_reads_the_documented_com_vtable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ctypes, "WINFUNCTYPE", ctypes.CFUNCTYPE, raising=False)
    signature = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_int)
    callback = signature(lambda _self, arg: arg + 1)
    table = (ctypes.c_void_p * 1)(ctypes.cast(callback, ctypes.c_void_p))
    table_pointer = ctypes.cast(table, ctypes.POINTER(ctypes.c_void_p))
    instance = ctypes.cast(ctypes.pointer(table_pointer), ctypes.c_void_p)
    assert picker._method(instance, 0, ctypes.c_int, ctypes.c_int)(instance, 2) == 3
