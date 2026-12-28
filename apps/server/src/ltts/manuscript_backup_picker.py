# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Open the host filesystem folder picker for manuscript backups.

Scope: Windows COM dialog and the macOS system folder prompt on a dedicated request thread.
Does NOT belong: Persisting settings or authorizing host filesystem paths.
"""

from __future__ import annotations

import ctypes
import os
import subprocess
import sys
from threading import Lock
from typing import Any
from uuid import UUID

from ltts.errors import ConflictError

_DIALOG_LOCK = Lock()
_OSASCRIPT = "/usr/bin/osascript"
# Use Standard Additions directly. No shell, Finder automation, path or user input goes into the script.
_MAC_PICKER = """try
    set destination to choose folder with prompt "Choose a folder for TTSNative manuscript backups"
    return POSIX path of destination
on error number -128
    return "cancelled"
end try"""
_CANCELLED = -2147023673  # HRESULT_FROM_WIN32(ERROR_CANCELLED)
_OPEN_DIALOG = UUID("dc1c5a9c-e88a-4dde-a5a1-60f82a20aef7")
_OPEN_DIALOG_INTERFACE = UUID("d57c7288-d4ad-4768-be02-9d969532d960")
_FOLDER_OPTIONS = 0x20 | 0x40 | 0x800 | 0x2000000  # PICKFOLDERS, FORCEFILESYSTEM, PATHMUSTEXIST, DONTADDTORECENT
_FILESYSTEM_PATH = 0x80058000  # SIGDN_FILESYSPATH

# Slots in the Windows SDK interfaces IUnknown, IFileDialog and IShellItem.
_RELEASE, _SHOW, _SET_OPTIONS, _GET_OPTIONS, _SET_TITLE, _GET_RESULT = 2, 3, 9, 10, 17, 20
_GET_DISPLAY_NAME = 5


def can_choose_directory() -> bool:
    return (
        os.access(_OSASCRIPT, os.X_OK)
        if sys.platform == "darwin"
        else sys.platform == "win32" and hasattr(ctypes, "windll")
    )


def choose_directory() -> str | None:
    if not can_choose_directory():
        raise _unavailable()
    if not _DIALOG_LOCK.acquire(blocking=False):
        raise ConflictError("A backup folder picker is already open.", code="manuscript_backup_picker_busy")
    try:
        return _mac_picker() if sys.platform == "darwin" else _windows_picker()
    finally:
        _DIALOG_LOCK.release()


def _unavailable() -> ConflictError:
    return ConflictError(
        "The folder picker is unavailable. Enter the folder path instead.", code="manuscript_backup_picker"
    )


def _mac_picker() -> str | None:
    try:
        result = subprocess.run(  # noqa: S603 - only the fixed macOS utility and fixed prompt above
            [_OSASCRIPT, "-e", _MAC_PICKER],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=120,
        )
        response = result.stdout.decode("utf-8").removesuffix("\n")
    except (OSError, subprocess.SubprocessError, UnicodeDecodeError):
        # A child error or undecodable selection can include private folder names.
        raise _unavailable() from None
    if response == "cancelled":
        return None
    # Reject paths that the single-line form or its whitespace trimming would silently change.
    directory = response.rstrip("/")
    if not directory.startswith("/") or any(char in directory for char in "\0\r\n") or directory != directory.strip():
        raise _unavailable()
    return directory


def _check(result: int) -> None:
    if result < 0:
        raise _unavailable()


def _method(instance: ctypes.c_void_p, slot: int, return_type: type, *argument_types: type) -> Any:
    vtable = ctypes.cast(instance, ctypes.POINTER(ctypes.POINTER(ctypes.c_void_p))).contents
    factory = getattr(ctypes, "WINFUNCTYPE")  # noqa: B009 - use the Windows function only on the host platform
    return factory(return_type, ctypes.c_void_p, *argument_types)(vtable[slot])


def _release(instance: ctypes.c_void_p) -> None:
    _method(instance, _RELEASE, ctypes.c_ulong)(instance)


def _windows_picker() -> str | None:
    ole = getattr(ctypes, "windll").ole32  # noqa: B009 - use the Windows library only on the host platform
    _check(ole.CoInitializeEx(None, 2))  # The native dialog requires a single-threaded apartment.
    try:
        clsid, iid = (
            (ctypes.c_ubyte * 16).from_buffer_copy(value.bytes_le) for value in (_OPEN_DIALOG, _OPEN_DIALOG_INTERFACE)
        )
        dialog = ctypes.c_void_p()
        _check(ole.CoCreateInstance(ctypes.byref(clsid), None, 1, ctypes.byref(iid), ctypes.byref(dialog)))
        try:
            return _show_folders(dialog, ole)
        finally:
            _release(dialog)
    finally:
        ole.CoUninitialize()


def _show_folders(dialog: ctypes.c_void_p, ole: Any) -> str | None:
    options = ctypes.c_uint32()
    _check(_method(dialog, _GET_OPTIONS, ctypes.c_long, ctypes.c_void_p)(dialog, ctypes.byref(options)))
    _check(_method(dialog, _SET_OPTIONS, ctypes.c_long, ctypes.c_uint32)(dialog, options.value | _FOLDER_OPTIONS))
    _check(_method(dialog, _SET_TITLE, ctypes.c_long, ctypes.c_wchar_p)(dialog, "Choose a manuscript backup folder"))
    status = _method(dialog, _SHOW, ctypes.c_long, ctypes.c_void_p)(dialog, None)
    if status == _CANCELLED:
        return None
    _check(status)
    item = ctypes.c_void_p()
    _check(_method(dialog, _GET_RESULT, ctypes.c_long, ctypes.c_void_p)(dialog, ctypes.byref(item)))
    try:
        path = ctypes.c_wchar_p()
        _check(
            _method(item, _GET_DISPLAY_NAME, ctypes.c_long, ctypes.c_uint32, ctypes.c_void_p)(
                item, _FILESYSTEM_PATH, ctypes.byref(path)
            )
        )
        try:
            return path.value
        finally:
            ole.CoTaskMemFree(path)
    finally:
        _release(item)
