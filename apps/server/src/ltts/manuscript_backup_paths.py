# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Resolve and validate the external manuscript backup folder.

Scope: Host Documents defaults, protected filesystem roots and opening the host file manager.
Does NOT belong: Backup contents, scheduled writes or recovery transactions.
"""

from __future__ import annotations

import ctypes
import os
import shutil
import stat
import subprocess
import sys
import unicodedata
from collections.abc import Iterator
from pathlib import Path
from uuid import UUID

from ltts.config import REPO_ROOT, Settings
from ltts.errors import ConflictError

_DOCUMENTS_ID = UUID("fdd39ad0-238f-46af-adb4-6c85480369c7")
_KF_FLAG_DONT_VERIFY = 0x4000
_RPC_E_CHANGED_MODE = -2147417850
_NAME_SURROGATE = 0x20000000
_DESKTOP_ID = "com.ttsnative.desktop"
_NO_DOCUMENTS = "Windows Documents is unavailable."


def _windows_documents() -> Path:
    windows = getattr(ctypes, "windll", None)
    if windows is None:
        raise OSError(_NO_DOCUMENTS)
    # Any request or background worker thread may ask the shell for the current user's folder.
    com_status = windows.ole32.CoInitializeEx(None, 0)
    if com_status < 0 and com_status != _RPC_E_CHANGED_MODE:
        raise OSError(_NO_DOCUMENTS)
    folder_id = (ctypes.c_ubyte * 16).from_buffer_copy(_DOCUMENTS_ID.bytes_le)
    folder = ctypes.c_wchar_p()
    try:
        result = windows.shell32.SHGetKnownFolderPath(folder_id, _KF_FLAG_DONT_VERIFY, None, ctypes.byref(folder))
        if result < 0 or not folder.value:
            raise OSError(_NO_DOCUMENTS)
        return Path(folder.value)
    finally:
        windows.ole32.CoTaskMemFree(folder)
        if com_status >= 0:
            windows.ole32.CoUninitialize()


def _xdg_documents(home: Path) -> Path:
    config = Path(os.environ.get("XDG_CONFIG_HOME") or home / ".config")
    try:
        lines = (config / "user-dirs.dirs").read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return home / "Documents"
    for line in lines:
        if line.startswith('XDG_DOCUMENTS_DIR="') and line.endswith('"'):
            value = line[len('XDG_DOCUMENTS_DIR="') : -1].replace("$HOME", str(home))
            path = Path(value)
            if path.is_absolute():
                return path
    return home / "Documents"


def default_directory(settings: Settings) -> Path:
    if settings.manuscript_backup_dir is not None:
        return settings.manuscript_backup_dir
    if settings.env == "test":
        return settings.resolved_data_dir.parent / "manuscript-backups"
    if sys.platform == "win32":
        documents = _windows_documents()
    elif sys.platform.startswith("linux"):
        documents = _xdg_documents(Path.home())
    else:
        documents = Path.home() / "Documents"
    # The OS may intentionally redirect the user's Documents folder to a different volume.
    return documents.resolve() / "TTSNative" / "Manuscript Backups"


def _unsafe(st: os.stat_result) -> bool:
    # Cloud placeholders may have a reparse tag without redirecting the file or directory name.
    return stat.S_ISLNK(st.st_mode) or bool(getattr(st, "st_reparse_tag", 0) & _NAME_SURROGATE)


def _invalid_path() -> ConflictError:
    return ConflictError(
        "Choose an absolute folder outside TTSNative’s app and data folders, without links or junctions.",
        code="manuscript_backup_location",
    )


def _checked_path(path: Path) -> None:
    for part in (*reversed(path.parents), path):
        try:
            info = part.lstat()
        except FileNotFoundError:
            continue
        if _unsafe(info) or not stat.S_ISDIR(info.st_mode):
            raise _invalid_path()


def _install_root(settings: Settings) -> Path:
    if not settings.agent_launcher:
        return REPO_ROOT
    directory = Path(settings.agent_launcher).resolve().parent
    if sys.platform == "darwin":
        # The executable lives in Contents/MacOS, but upgrading replaces the whole bundle.
        directory = next((folder for folder in directory.parents if folder.suffix.casefold() == ".app"), directory)
    return directory


def _comparison_path(path: Path) -> Path:
    # A case variant or a different Unicode spelling can refer to the same folder on macOS.
    if sys.platform == "darwin":
        path = Path(unicodedata.normalize("NFD", str(path)).casefold())
    return path


def _managed_roots(settings: Settings) -> Iterator[Path]:
    data = settings.resolved_data_dir
    yield data.parent if settings.agent_kind == "desktop" else data
    yield settings.resolved_models_dir
    yield settings.resolved_engines_dir
    for folder in (settings.error_log_dir, settings.bundled_models_dir, settings.agent_discovery_dir):
        if folder is not None:
            yield folder.resolve()
    yield _install_root(settings)
    if sys.platform == "win32":
        local = os.environ.get("LOCALAPPDATA")
        roaming = os.environ.get("APPDATA")
        if local:
            yield (Path(local) / _DESKTOP_ID).resolve()
            yield (Path(local) / "Packages").resolve()
        if roaming:
            yield (Path(roaming) / _DESKTOP_ID).resolve()


def safe_directory(path: Path, settings: Settings, *, create: bool = False) -> Path:
    invalid_segments = any(part.is_reserved() or ":" in part.name for part in (path, *path.parents) if part.name)
    if not path.is_absolute() or ".." in path.parts or invalid_segments or str(path).startswith(("\\\\?\\", "\\\\.\\")):
        raise _invalid_path()
    _checked_path(path)
    root = path.resolve()
    candidate = _comparison_path(root)
    for protected in map(_comparison_path, _managed_roots(settings)):
        if protected.is_relative_to(candidate) or candidate.is_relative_to(protected):
            raise _invalid_path()
    return safe_subdirectory(root, create=create)


def safe_subdirectory(folder: Path, *, create: bool = False) -> Path:
    _checked_path(folder)
    if create:
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        _checked_path(folder)
    return folder


def file_stat(path: Path) -> os.stat_result | None:
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    return info if stat.S_ISREG(info.st_mode) and not _unsafe(info) else None


def show_directory(path: Path) -> None:
    if sys.platform == "win32":
        os.startfile(path)  # noqa: S606 - call the OS file manager with a validated directory
    else:
        _show_posix_directory(path)


def _show_posix_directory(path: Path) -> None:
    executable = shutil.which("open" if sys.platform == "darwin" else "xdg-open")
    if executable is None:
        raise ConflictError("Open the folder from your file manager.", code="manuscript_backup_open")
    try:
        # A local file manager and one validated absolute path.
        subprocess.run(  # noqa: S603
            [executable, str(path)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=True,
            timeout=5,
        )
    except subprocess.SubprocessError as exc:
        raise ConflictError("Open the folder from your file manager.", code="manuscript_backup_open") from exc
