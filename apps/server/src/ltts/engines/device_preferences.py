# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
# Purpose: Persist a local speech engine device preference.
# Scope: Atomic writes and recovery from an absent or unreadable setting.
# Does NOT belong: Picking a runtime or configuring the machine.
"""Store engine processing preferences atomically apart from installed model and runtime files."""

from pathlib import Path
from typing import cast, get_args

from ltts.common import new_id
from ltts.engines.base import DevicePreference


def read_preference(path: Path) -> str:
    try:
        return path.read_text(encoding="ascii").strip()
    except (OSError, UnicodeError):
        return "auto"


def load_device_preference(path: Path) -> DevicePreference:
    saved = read_preference(path)
    return cast(DevicePreference, saved) if saved in get_args(DevicePreference) else "auto"


def save_device_preference(path: Path, preference: str) -> None:
    temporary = path.with_name(f"{path.name}.{new_id()}.tmp")
    try:
        temporary.write_text(preference, encoding="ascii")
        temporary.replace(path)
    finally:
        temporary.unlink(missing_ok=True)
