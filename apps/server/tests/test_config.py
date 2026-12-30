# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Verify where server settings come from and which source wins.

Scope: The ``.env`` file format, ``LTTS_*`` environment variables, explicit values and refused values.
Does NOT belong: What each setting does (tested with the feature it configures).
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from pydantic import ValidationError

from ltts import config
from ltts.config import Settings, read_env_file


@pytest.fixture
def env_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    for name in [name for name in os.environ if name.upper().startswith("LTTS_")]:
        monkeypatch.delenv(name)
    monkeypatch.setattr(config, "ENV_FILE", tmp_path / ".env")
    return tmp_path / ".env"


@pytest.mark.parametrize(
    "line,value",
    [
        ("NAME=plain", "plain"),
        ("  export NAME = two words  ", "two words"),
        ("NAME=kept#hash # a comment", "kept#hash"),
        ("NAME=   # only a comment", ""),
        ("NAME=", ""),
        ("NAME='in # quotes' # a comment", "in # quotes"),
        (r'NAME="say \"hi\""', 'say "hi"'),
        (r'NAME="C:\new\books"', r"C:\new\books"),
        ('NAME=["a.local", "b.local"]', '["a.local", "b.local"]'),
        ("NAME=${OUTER}/books", "outside/books"),
        ("NAME=${MISSING:-other}${MISSING}", "other"),
        ("FIRST=1\nNAME=${FIRST}2", "12"),
        ("NAME=1\r\nNAME=2\r\n", "2"),
        ("\ufeffNAME=after a byte order mark", "after a byte order mark"),
    ],
)
def test_reads_env_file_lines(env_file: Path, monkeypatch: pytest.MonkeyPatch, line: str, value: str) -> None:
    monkeypatch.setenv("OUTER", "outside")
    env_file.write_bytes(line.encode())
    assert read_env_file(env_file)["NAME"] == value


def test_ignores_lines_that_set_nothing(env_file: Path) -> None:
    assert read_env_file(env_file) == {}  # no file
    env_file.write_text('# NAME=1\n\nnonsense\nNAME="unfinished\nNAME="x" trailing\n', encoding="utf-8")
    assert read_env_file(env_file) == {}


def test_explicit_values_win_over_the_environment_and_that_over_the_file(
    env_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    env_file.write_text(
        "LTTS_MAX_DOCUMENTS=7\nLTTS_MAX_UPLOAD_MB=8\nLTTS_HOST=file\nMAX_PDF_PAGES=3\n", encoding="utf-8"
    )
    monkeypatch.setenv("ltts_max_upload_mb", "9")  # names are not case-sensitive
    monkeypatch.setenv("LTTS_HOST", "environment")
    monkeypatch.setenv("LTTS_NOT_A_SETTING", "1")
    settings = Settings(host=" given ")
    assert (settings.max_documents, settings.max_upload_mb, settings.host) == (7, 9, "given")
    assert settings.max_pdf_pages == 2_000  # needs the prefix


def test_lists_are_json_and_bad_values_are_refused(env_file: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LTTS_EXTRA_ALLOWED_HOSTS", '["a.local", "b.local"]')
    assert Settings().extra_allowed_hosts == ["a.local", "b.local"]
    assert Settings(extra_allowed_hosts=["c.local"]).extra_allowed_hosts == ["c.local"]
    for name, value in (("EXTRA_ALLOWED_HOSTS", "a.local"), ("MAX_UPLOAD_MB", "ten"), ("ACCESS_TOKEN", "short")):
        with monkeypatch.context() as patch:
            patch.setenv(f"LTTS_{name}", value)
            with pytest.raises(ValidationError, match=name.lower()):
                Settings()
