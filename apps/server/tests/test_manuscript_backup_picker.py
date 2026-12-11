# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Test capability, cancellation and validation for the Windows backup folder picker.

Scope: Disposable local endpoints and mocked native Windows dialog results.
Does NOT belong: Interacting with a real user's local folders or desktop session.
"""

from __future__ import annotations

import ctypes
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from ltts import manuscript_backup
from ltts import manuscript_backup_picker as picker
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

    monkeypatch.setattr(manuscript_backup, "choose_directory", lambda: None)
    assert client.post(f"{_ROUTE}/choose-directory").json() == {"directory": None}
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
