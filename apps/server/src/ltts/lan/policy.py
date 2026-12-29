# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: What a phone or tablet on the network may do, and what stays on this computer.

Scope: A device that isn't paired may only load the app itself and pair (or ask whether it is
paired). A paired device may use only what is listed here (anything new stays on this computer until
it is added): read, listen, control playback, change reading preferences and pronunciations, add and
edit documents, organise the library (folders, collections, tags), style sentences, place sound
effects, and start, pause, resume and download exports. Sensitive operations
stay on this computer: LAN, speech API and integration settings, voices and their recordings,
engines, this computer's jobs, the system, importing web pages, and anything that throws work away
or uses this computer's accounts (deleting documents, exports or saved casts, cancelling an export,
sending one to Audiobookshelf). Starting costly work (exports, uploads) and short synthesis (voice
previews, another take of a sentence) are each limited per device.
Does NOT belong: Checking tokens or hosts (``security.py``) or pairing (``devices.py``).
"""

from __future__ import annotations

import re
import threading
import time
from collections.abc import Callable

from ltts.common import VOICE_ID_SEGMENT
from ltts.error_log import CLIENT_REFERENCE_ROUTE

PAIR_PATH = "/api/lan/pair"
PAIRING = {("POST", PAIR_PATH), ("GET", "/api/lan/device")}
SHARE_PATH = "/share-target"
LOCAL_ONLY = "Do this on the computer running TTSNative."
_READ = frozenset({"GET", "HEAD"})
_ID = r"[0-9a-f]{32}"
_PART = {
    "{id}": _ID,
    "{index}": r"[0-9]+",
    "{voice}": rf"(?=[A-Za-z0-9_:-]{{3,120}}/){VOICE_ID_SEGMENT}",
    "{audio}": r"[0-9a-f]{64}",
    "{work}": r"[a-z0-9][a-z0-9-]{2,79}",
}
_ITEM_PATH = "/{id}"
_DOCUMENT_COVER = _ITEM_PATH + "/cover"
_DIALOGUE_TAGS = "/dialogue"
# Only the routes below are reachable. Constrain variable segments as well, so a new
# literal route under the same prefix doesn't inherit the permissions of an ID route.
_ROUTES: dict[str, dict[str, tuple[str, ...]]] = {
    "/api": {
        "GET": (
            "/engines/chatterbox/startup",
            "/health", "/system", "/engines", "/jobs", "/jobs/{id}", "/voices", "/audio/{audio}",
            "/voice-profiles", "/voice-profiles/blends", "/voice-profiles/consent", "/cast-presets",
            "/sound-effects/library", "/discovery/search",
        ),
        "POST": ("/voices/{voice}/preview", CLIENT_REFERENCE_ROUTE),
    },
    "/api/preferences": {
        "GET": ("", _DIALOGUE_TAGS),
        "PUT": ("", _DIALOGUE_TAGS),
        "POST": ("/reset",),
        "PATCH": (_DIALOGUE_TAGS,),
    },
    "/api/pronunciations": {
        "GET": ("",),
        "POST": ("", "/sounds"),
        "PUT": (_ITEM_PATH,),
        "DELETE": (_ITEM_PATH,),
    },
    "/api/simple-tts": {
        "POST": ("/open",),
    },
    "/api/exports": {
        "GET": ("", "/queue", "/history", _ITEM_PATH, "/{id}/download"),
        "POST": ("", "/{id}/pause", "/{id}/resume"),
    },
    "/api/documents": {
        "GET": (
            "", _ITEM_PATH, "/{id}/bookmarks", "/{id}/characters", "/{id}/cast/review", "/{id}/cleanup",
            _DOCUMENT_COVER, "/{id}/details", "/{id}/search", "/{id}/sections/{index}",
            "/{id}/segments/{index}/audio", "/{id}/styles", "/{id}/preset", "/{id}/sound-effects",
            "/{id}/sections/{index}/characters", "/{id}/ignored-text",
            "/{id}/media", "/{id}/media/{id}/audio", "/{id}/narration-rules", "/{id}/page-cleanup",
        ),
        "POST": (
            "/text", "/upload", "/{id}/bookmarks", "/{id}/cast-presets", "/{id}/cast-presets/{id}/apply",
            "/{id}/cleanup/apply", "/{id}/cleanup/undo", "/{id}/segments/{index}/takes", "/{id}/preset/apply",
            "/{id}/sound-effects", "/{id}/sound-effects/analyse", "/{id}/sound-effects/review",
            "/{id}/narration-rules/preview",
        ),
        "PUT": (
            "/{id}/cast", "/{id}/cast/review/{index}", "/{id}/characters", "/{id}/characters/aliases", _DOCUMENT_COVER,
            "/{id}/details", "/{id}/progress", "/{id}/styles", "/{id}/shelf", "/{id}/narration-rules",
            "/{id}/ignored-text", "/{id}/page-cleanup",
        ),
        "PATCH": ("/{id}/bookmarks/{id}", "/{id}/sections/{index}", "/{id}/sound-effects/{id}"),
        "DELETE": ("/{id}/bookmarks/{id}", _DOCUMENT_COVER, "/{id}/preset", "/{id}/sound-effects/{id}"),
    },
    "/api/library": {
        "GET": (
            "/tags", "/folders", "/collections", "/works", "/works/settings", "/works/credits",
            "/works/{work}/cover",
        ),
        "POST": ("/organize", "/folders", "/collections", "/collections/{id}/documents", "/works/{work}/open"),
        "PUT": ("/works/{work}/hidden",),
        "PATCH": ("/folders/{id}", "/collections/{id}"),
        "DELETE": ("/folders/{id}", "/collections/{id}"),
    },
}  # fmt: skip


def _route_pattern(path: str) -> re.Pattern[str]:
    return re.compile("/".join(_PART[part] if part.startswith("{") else re.escape(part) for part in path.split("/")))


_ALLOWED = tuple(
    (method, _route_pattern(prefix + path))
    for prefix, methods in _ROUTES.items()
    for method, paths in methods.items()
    for path in paths
)

# Starting work that costs minutes of synthesis or stores files.
_COSTLY = re.compile(
    rf"^/api/(exports|exports/{_ID}/resume|documents/(upload|text)|documents/{_ID}/cover|"
    r"library/works/[a-z0-9-]+/open|simple-tts/open)/?$"
)
COSTLY_PER_WINDOW = 20
COSTLY_WINDOW_S = 600.0
# Seconds of synthesis each, asked for freely in moderation: a voice's preview, or another take of one sentence.
_BRIEF = re.compile(rf"^/api/(voices/[^/]+/preview|documents/{_ID}/(segments/[0-9]+/takes|narration-rules/preview))/?$")
BRIEF_PER_WINDOW = 60


def _under(path: str, prefix: str) -> bool:
    return path == prefix or path.startswith(f"{prefix}/")


def _api_path(path: str) -> bool:
    return any(_under(path, prefix) for prefix in ("/api", "/v1", "/docs", "/redoc", "/openapi.json"))


def lan_administration(method: str, path: str) -> bool:
    return _under(path, "/api/lan") and (method, path) not in PAIRING


def open_to_unpaired(method: str, path: str) -> bool:
    """The app itself (not the API) and pairing are all a device may reach before it is paired."""
    if (method, path) in PAIRING:
        return True
    return method in _READ and not _api_path(path)


def refused_remotely(method: str, path: str) -> bool:
    """Whether a paired device must do this on the computer instead."""
    if (method, path) in PAIRING or (method, path) == ("POST", SHARE_PATH):
        return False
    if not _api_path(path):
        return method not in _READ  # the app's own pages
    method = "GET" if method == "HEAD" else method
    path = path.removesuffix("/")
    return not any(method == allowed and pattern.fullmatch(path) for allowed, pattern in _ALLOWED)


def costly(method: str, path: str) -> bool:
    """Starting or resuming an export, uploading content, or extracting a file for Simple TTS."""
    return method in ("POST", "PUT") and (path == SHARE_PATH or bool(_COSTLY.match(path)))


def brief(method: str, path: str) -> bool:
    """A voice preview or another take of a sentence: seconds of synthesis each, limited per device."""
    return method == "POST" and bool(_BRIEF.match(path))


class WorkBudget:
    """Limit requests per device, and optionally across devices, over a sliding window."""

    def __init__(
        self,
        limit: int = COSTLY_PER_WINDOW,
        clock: Callable[[], float] = time.monotonic,
        *,
        total_limit: int | None = None,
    ):
        self._limit = limit
        self._total_limit = total_limit
        self._clock = clock
        self._used: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def allow(self, device_id: str) -> bool:
        with self._lock:
            now = self._clock()
            self._used = {key: kept for key, used in self._used.items() if (kept := self._recent(used, now))}
            recent = self._used.get(device_id, [])
            if len(recent) >= self._limit:
                return False
            if self._total_limit is not None and sum(map(len, self._used.values())) >= self._total_limit:
                return False
            self._used[device_id] = [*recent, now]
            return True

    @staticmethod
    def _recent(used: list[float], now: float) -> list[float]:
        return [moment for moment in used if moment > now - COSTLY_WINDOW_S]
