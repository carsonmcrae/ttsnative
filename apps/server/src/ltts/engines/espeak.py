# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Turn text into the phonemes a voice model reads, with the bundled eSpeak NG library.

Scope: Loads the library once, chooses a language and returns IPA with stress marks, keeping the text's
punctuation, which eSpeak drops and the models read as pauses and intonation. A word whose exact sounds
were chosen (``exact_sounds.py``) keeps them, while the words around it are read as usual. eSpeak holds one
process-wide state, so every call shares a lock.
Does NOT belong: The models' phoneme vocabularies (``kokoro_model.py``, ``piper.py``) or rewriting text
for reading aloud (``synthesis/english.py``).
"""

from __future__ import annotations

import ctypes
import re
import threading
from functools import lru_cache
from pathlib import Path
from tempfile import TemporaryDirectory

from ltts.engines import exact_sounds

# speak_lib.h: AUDIO_OUTPUT_RETRIEVAL never opens a sound device; the initialise option makes a failure
# return instead of ending the process; UTF-8 text in; IPA out.
_AUDIO_OUTPUT_RETRIEVAL = 1
_INITIALIZE_DONT_EXIT = 0x8000
_CHARS_UTF8 = 1
_PHONEMES_IPA = 0x02
_LONGEST_PATH = 1024
_BREAKS = ";:,.!?¡¿—…"  # these end a clause; quotes and brackets don't, so words still link across them
_MARKS = _BREAKS + '"«»“”(){}[]' + exact_sounds.MARKS
# Runs of punctuation with the spaces around them, except the point or comma inside a number.
_PUNCTUATION = re.compile(rf"(?:\s*(?!(?<=\d)[.,]\d)[{re.escape(_MARKS)}]\s*)+")
_lock = threading.Lock()
_language: list[str] = []  # the language eSpeak is set to; loading one again costs more than a sentence


class _VoiceProperties(ctypes.Structure):
    _fields_ = (
        ("name", ctypes.c_char_p),
        ("languages", ctypes.c_char_p),
        ("identifier", ctypes.c_char_p),
        ("gender", ctypes.c_ubyte),
        ("age", ctypes.c_ubyte),
        ("variant", ctypes.c_ubyte),
        ("reserved", ctypes.c_ubyte),
        ("score", ctypes.c_int),
        ("spare", ctypes.c_void_p),
    )


def _openable(folder: str) -> str:
    """``folder`` as eSpeak can open it.

    eSpeak keeps the path in a buffer of 230 bytes on Windows and 160 elsewhere, and quietly uses another folder
    when it doesn't fit; an app inside a Mac bundle is deeper than that. On Windows it also can't follow letters
    outside ASCII, such as in a user's name. Windows' short name for the folder solves both, unless the drive
    keeps no short names. Elsewhere a short link to the folder does.
    """
    windows = getattr(ctypes, "windll", None)
    if len(folder.encode()) < (230 if windows else 160) and (folder.isascii() or not windows):
        return folder
    if windows:
        short = ctypes.create_unicode_buffer(_LONGEST_PATH)
        windows.kernel32.GetShortPathNameW(folder, short, _LONGEST_PATH)
        return short.value or folder
    link = Path(_links().name) / "espeak-ng-data"
    if not link.is_symlink():  # there already when starting eSpeak is tried again
        link.symlink_to(folder, target_is_directory=True)
    return str(link)


@lru_cache(maxsize=1)
def _links() -> TemporaryDirectory[str]:
    """Holds the link for as long as the app runs, because eSpeak opens more files whenever the language changes."""
    return TemporaryDirectory(prefix="ttsnative-")


@lru_cache(maxsize=1)
def _library() -> ctypes.CDLL:
    import espeakng_loader

    library = ctypes.CDLL(espeakng_loader.get_library_path())
    library.espeak_TextToPhonemes.argtypes = (ctypes.POINTER(ctypes.c_char_p), ctypes.c_int, ctypes.c_int)
    library.espeak_TextToPhonemes.restype = ctypes.c_char_p
    library.espeak_SetVoiceByProperties.argtypes = (ctypes.POINTER(_VoiceProperties),)
    data = _openable(espeakng_loader.get_data_path()).encode()
    if library.espeak_Initialize(_AUDIO_OUTPUT_RETRIEVAL, 0, data, _INITIALIZE_DONT_EXIT) <= 0:
        raise RuntimeError("eSpeak NG couldn't start: its data folder is missing or can't be opened.")
    return library


def _speak(library: ctypes.CDLL, text: str) -> str:
    """The phonemes of text without punctuation; eSpeak reads it clause by clause and moves the pointer on."""
    pointer = ctypes.c_char_p(text.encode("utf-8"))
    clauses = []
    while pointer.value is not None:
        found = library.espeak_TextToPhonemes(ctypes.byref(pointer), _CHARS_UTF8, _PHONEMES_IPA)
        clauses.append((found or b"").decode("utf-8").strip())
    return " ".join(clause for clause in clauses if clause)


def _clause(library: ctypes.CDLL, pieces: list[str]) -> list[str]:
    """How each piece of one clause sounds when the clause is read as a whole.

    The pieces were separated by quotes or brackets. eSpeak may join or add words, so they are told apart by how
    many words each makes when read alone; if the counts disagree, those separate readings are used.
    """
    alone = [_speak(library, piece) for piece in pieces]
    counts = [len(piece.split()) for piece in alone]
    if len(pieces) - counts.count(0) < 2:  # nothing to link
        return alone
    words = _speak(library, "\n".join(piece for piece, count in zip(pieces, counts, strict=True) if count)).split()
    if len(words) != sum(counts):
        return alone
    return [" ".join(words[sum(counts[:at]) :][:count]) for at, count in enumerate(counts)]


def _line(library: ctypes.CDLL, text: str) -> str:
    marks, spoken, pieces, position = list[str](), list[str](), list[str](), 0
    for mark in _PUNCTUATION.finditer(text):
        pieces.append(text[position : mark.start()])
        position = mark.end()
        marks.append(mark.group())
        if any(letter in _BREAKS for letter in mark.group()):
            spoken += _clause(library, pieces)
            pieces = []
    spoken += _clause(library, [*pieces, text[position:]])
    result = ""
    for piece, ending in zip(spoken, [*marks, ""], strict=True):
        # Where nothing is spoken between two marks, only the second one's spacing counts.
        result = (result + piece if piece else result.rstrip()) + ending
    return result.strip()


def phonemes(text: str, language: str) -> str:
    """``text`` as IPA with stress marks and its own punctuation, read in an eSpeak ``language`` ("en-gb")."""
    with _lock:
        library = _library()
        if _language != [language]:
            _language.clear()
            if library.espeak_SetVoiceByProperties(ctypes.byref(_VoiceProperties(languages=language.encode()))) != 0:
                raise ValueError(f"eSpeak NG has no voice for {language}.")
            _language.append(language)
        text, sounds = exact_sounds.take_out(text, language)
        return exact_sounds.put_back(
            " ".join(filter(None, (_line(library, line) for line in text.split("\n")))), sounds
        )
