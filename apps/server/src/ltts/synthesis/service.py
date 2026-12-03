# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Produce audio for a document segment or arbitrary preview text, using the cache first.

Scope: Plans a document sentence with ``documents.styling``: its voice (its own, its character's,
the dialogue voice or the reader's), effect, sound, speaking style, take and pause, and narration and
quoted speech voiced separately where the cast asks for it. It then rewrites display text into speech
text (the sentence's own pronunciations, its document's and the library's, normalisation) and builds a
render job (``render.py``). The job waits on the right engine's queue at the right priority, and the result is
cached by a key that changes whenever the sound would. Offers a blocking API for export jobs and an
async one that stops waiting (and releases queued work) when the HTTP client disconnects, plus
candidate takes of one sentence, and which sentences are skipped (left out of exports and playback).
Does NOT belong: HTTP routing, export assembly or how a job is rendered (``render.py``).
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import sqlite3
import threading
import time
from collections.abc import Awaitable, Callable
from concurrent.futures import Future
from contextlib import suppress
from dataclasses import dataclass, fields, replace

from ltts.audio import PAUSE_SECONDS, Float32Array, encode_wav, read_audio
from ltts.documents.casting import CastingStore
from ltts.documents.narration_exclusions import Ranges, has_speech, within
from ltts.documents.narration_rules import ActiveRules
from ltts.documents.normalize import speech_text
from ltts.documents.repository import DocumentRepository
from ltts.documents.styling import SegmentPlan, Sound, StylingStore
from ltts.engines.base import AudioClip, Engine, EngineControl
from ltts.engines.registry import EngineRegistry, ResolvedVoice
from ltts.errors import AppError, SynthesisError
from ltts.synthesis import emphasis
from ltts.synthesis.cache import AudioCache, CachedAudio, encode_word_timing
from ltts.synthesis.english import english_speech
from ltts.synthesis.render import TAKE_ENGINES, Piece, RenderJob, render, tuned
from ltts.synthesis.scheduler import PRIORITY_PLAYBACK, PRIORITY_PREFETCH, EngineScheduler

log = logging.getLogger("ltts.synthesis")
MAX_PREVIEW_CHARS = 400
SOUND_ENGINES = frozenset({"chatterbox"})  # engines that perform a sound tag instead of reading it out


class ClientGoneError(Exception):
    """The requester disconnected before audio was ready."""


@dataclass(frozen=True, slots=True)
class SpokenPlan(SegmentPlan):
    """A plan that also says whose pronunciations apply: a document sentence's document's as well as the
    library's, or none (``dictionary=False``) to hear a word exactly as written."""

    document_id: str | None = None
    dictionary: bool = True
    ignored: Ranges = ()


def _constant(value: str) -> Callable[[re.Match[str]], str]:
    return lambda _match: value


def _replace(text: str, replacements: tuple[tuple[str, str], ...]) -> str:
    """Whole-word replacements (the replacement is used literally, never as a pattern)."""
    for written, spoken in replacements:
        text = re.sub(rf"(?<!\w){re.escape(written)}(?!\w)", _constant(spoken), text)
    return text


def _reading_parts(plan: SegmentPlan, text: str) -> list[tuple[str, str, emphasis.WordFocus]]:
    sources = [(part.text, part.voice_id, part.start) for part in plan.parts] or [(text, plan.voice_id, 0)]
    ignored = plan.ignored if isinstance(plan, SpokenPlan) else ()
    if not ignored and not plan.rules.emphasis:
        return [(part, voice, ()) for part, voice, _ in sources]
    result: list[tuple[str, str, emphasis.WordFocus]] = []
    omitted_part = False
    for part, voice, start in sources:
        spoken, focus = emphasis.reading_source(
            part, start, plan.rules.emphasis, within(ignored, start, start + len(part))
        )
        if ignored and not has_speech(spoken):
            omitted_part = True
            continue
        if omitted_part and result and result[-1][1] == voice:
            previous, _, earlier = result[-1]
            offset = emphasis.word_count(previous) if focus else 0
            together = earlier + tuple((index + offset, level) for index, level in focus)
            result[-1] = (f"{previous} {spoken}", voice, together)
        else:
            result.append((spoken, voice, focus))
        omitted_part = False
    return result


class SynthesisService:
    def __init__(
        self,
        registry: EngineRegistry,
        cache: AudioCache,
        documents: DocumentRepository,
        pronounce: Callable[[str, str | None], str] = lambda text, _document_id: text,
        styling: StylingStore | None = None,
        casting: CastingStore | None = None,
    ):
        self._registry = registry
        self._cache = cache
        self._documents = documents
        self._pronounce = pronounce  # the pronunciation dictionary (text, document), applied before normalising
        self._styling = styling
        self._casting = casting
        self._ignored_text = styling.ignored_text if styling else None
        self._schedulers: dict[str, EngineScheduler] = {}
        self._pace_controls: dict[str, EngineControl | None] = {}
        self._lock = threading.Lock()

    def _scheduler(self, engine_id: str) -> EngineScheduler:
        with self._lock:
            if engine_id not in self._schedulers:
                self._schedulers[engine_id] = EngineScheduler(engine_id)
            return self._schedulers[engine_id]

    # -- planning --------------------------------------------------------------
    def plan_segment(
        self,
        document_id: str,
        index: int,
        text: str,
        voice_id: str,
        *,
        rule_snapshot: ActiveRules | None = None,
        ignored: Ranges | None = None,
    ) -> SegmentPlan:
        """Which voices read a document sentence, and how (a plain plan without styling), with the
        document's own pronunciations."""
        plan = SegmentPlan(voice_id)
        if self._styling is not None:
            characters = self._casting.voices(document_id) if self._casting else None
            plan = self._styling.plan(document_id, index, text, voice_id, characters, rule_snapshot=rule_snapshot)
        if ignored is None:
            ignored = self._ignored_text.for_segment(document_id, index, text) if self._ignored_text else ()
        return SpokenPlan(
            **{field.name: getattr(plan, field.name) for field in fields(plan)},
            document_id=document_id,
            ignored=ignored,
        )

    def narration_rules_snapshot(self, document_id: str) -> ActiveRules:
        """Keep rules consistent throughout one export run (including a resumed run)."""
        return self._styling.narration_rules.active(document_id) if self._styling else {}

    def skipped(self, document_id: str) -> set[int]:
        """The sentences of a document that are never read (the cleanup's finds, or skipped by hand)."""
        return self._styling.skipped(document_id) if self._styling else set()

    def export_speech_snapshot(self, document_id: str) -> tuple[dict[int, Ranges], set[int]]:
        """Keep skipped sentences and ignored ranges from the same revision of the book."""
        if self._ignored_text is not None:
            return self._ignored_text.export_snapshot(document_id)
        return {}, self.skipped(document_id)

    def _spoken(self, text: str, voice: ResolvedVoice, sound: Sound | None, plan: SegmentPlan | None = None) -> str:
        """What the engine is asked to say: the sentence's and the dictionary's pronunciations, speech
        normalisation, then the sound to make first (only for an engine that performs it)."""
        written = _replace(text, plan.replacements) if plan and plan.replacements else text
        if not isinstance(plan, SpokenPlan):
            written = self._pronounce(written, None)
        elif plan.dictionary:
            written = self._pronounce(written, plan.document_id)
        spoken = speech_text(written)
        if voice.spec.language_code.startswith("en"):
            spoken = english_speech(spoken)  # money, times, years and abbreviations the way a narrator reads them
        if isinstance(plan, SpokenPlan) and plan.ignored and not has_speech(spoken):
            return ""
        spoken = spoken or "."
        return f"[{sound}] {spoken}" if sound and voice.engine.id in SOUND_ENGINES else spoken

    def job(self, voice: str | SegmentPlan, text: str, boundary: str, pace: float) -> RenderJob:
        plan = voice if isinstance(voice, SegmentPlan) else SegmentPlan(voice)
        pieces: list[Piece] = []
        for part_text, part_voice, focus in _reading_parts(plan, text):
            resolved = self._registry.resolve(part_voice)
            spoken = self._spoken(part_text, resolved, plan.sound if not pieces else None, plan)
            if spoken:
                spec = tuned(resolved, plan.style, plan.take, plan.steady)
                adjusted = self._adjust_pace(resolved.engine, pace, plan.rules.pace_scale)
                applied = emphasis.spoken_focus(part_text, spoken, focus) if emphasis.supported(resolved) else ()
                pieces.append(Piece(resolved, spec, spoken, adjusted, applied))
        if not pieces:
            # A stale playback or prefetch request can still arrive for a newly omitted sentence.
            # Return a brief silent clip to advance the player without calling an engine.
            resolved = self._registry.resolve(plan.voice_id)
            return RenderJob((Piece(resolved, resolved.spec, ""),), boundary, pace, pause_ms=0, silent=True)
        pause_ms = plan.pause_ms
        if pause_ms is None and plan.rules.extra_pause_ms:
            pause_ms = round(1000 * PAUSE_SECONDS.get(boundary, 0.3)) + plan.rules.extra_pause_ms
        return RenderJob(tuple(pieces), boundary, pace, plan.effect, pause_ms)

    def _pace_control(self, engine: Engine) -> EngineControl | None:
        # Capabilities are static for an engine. Its status check can inspect files on disk.
        if engine.id not in self._pace_controls:
            self._pace_controls[engine.id] = next((c for c in engine.info().controls if c.name == "pace"), None)
        return self._pace_controls[engine.id]

    def supports_pace(self, voice_id: str) -> bool:
        return self._pace_control(self._registry.resolve(voice_id).engine) is not None

    def supports_emphasis(self, voice_id: str) -> bool:
        return emphasis.supported(self._registry.resolve(voice_id))

    def _adjust_pace(self, engine: Engine, pace: float, scale: float) -> float | None:
        """The supported pace for one voice, or None to keep the reader's pace."""
        if scale == 1 or (control := self._pace_control(engine)) is None:
            return None
        adjusted = round(min(control.maximum, max(control.minimum, pace * scale)), 2)
        return adjusted if adjusted != pace else None

    def key_for(self, voice: str | SegmentPlan, text: str, boundary: str, pace: float) -> str:
        """The cache key a render would use; it changes whenever the audio would (text, voice, styling, engine)."""
        return self.job(voice, text, boundary, pace).key()

    def supports_takes(self, plan: SegmentPlan) -> bool:
        """Whether another take of this sentence can sound different (built-in voices are always the same)."""
        voices = [part.voice_id for part in plan.parts] or [plan.voice_id]
        return any(self._registry.resolve(voice).engine.id in TAKE_ENGINES for voice in voices)

    # -- rendering -------------------------------------------------------------
    def _render_clip(self, job: RenderJob) -> AudioClip:
        if len(job.pieces) != 1 or job.effect or not job.pieces[0].focus:
            return render(job)
        piece = job.pieces[0]
        ordinary = replace(job, pieces=(replace(piece, focus=()),))
        ordinary_key = ordinary.key()
        # Reuse the matching voice, pace and boundaries so an A/B preview differs only in
        # emphasis, even when another call to the native engine would sound slightly different.
        with self._cache.reserve(ordinary_key):
            previous = self._render(ordinary, ordinary_key)
            samples, rate = self.read(previous)
        intervals = previous.words_for(piece.spoken)
        times = tuple((start, end) for start, end in json.loads(intervals)) if intervals else ()
        adjusted = emphasis.apply(samples, rate, times, piece.focus, expected_words=emphasis.word_count(piece.spoken))
        return AudioClip(adjusted, rate, times)

    def _render(self, job: RenderJob, key: str) -> CachedAudio:
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        started = time.perf_counter()
        clip = self._render_clip(job)
        duration = len(clip.samples) / clip.sample_rate
        log.debug(
            "synthesised",
            extra={
                "engine": job.engine_id,
                "pieces": len(job.pieces),
                "audio_s": round(duration, 2),
                "elapsed_s": round(time.perf_counter() - started, 3),
            },
        )
        words = encode_word_timing(job.pieces[0].spoken, clip.word_times)
        return self._cache.put(
            key, encode_wav(clip.samples, clip.sample_rate), duration, job.engine_id, job.voice_id, words
        )

    def _submit(
        self, voice: str | SegmentPlan, text: str, boundary: str, pace: float, priority: int
    ) -> tuple[Future[CachedAudio], str, str]:
        job = self.job(voice, text, boundary, pace)
        key = job.key()
        self._cache.reserve_for_consumer(key)
        # A leased clip can be read while the engine is rendering something else.
        if priority in (PRIORITY_PLAYBACK, PRIORITY_PREFETCH):
            # Let the render path handle storage failures as it does on a cache miss.
            with suppress(OSError, sqlite3.Error):
                if (cached := self._cache.get(key)) is not None:
                    ready: Future[CachedAudio] = Future()
                    ready.set_result(cached)
                    return ready, key, job.engine_id
        future = self._scheduler(job.engine_id).submit(key, priority, lambda: self._render(job, key))
        return future, key, job.engine_id

    def cached_or_none(self, voice_id: str, text: str, boundary: str, pace: float) -> CachedAudio | None:
        return self._cache.get(self.key_for(voice_id, text, boundary, pace))

    def read(self, audio: CachedAudio) -> tuple[Float32Array, int]:
        """A rendered clip's samples (exports keep their own copy, so cache eviction can't lose them)."""
        return read_audio(audio.path)

    def language_of(self, voice_id: str) -> str:
        """A voice's language as a BCP 47 tag, such as ``en-US``."""
        code = self._registry.resolve(voice_id).spec.language_code or "en"
        language, _, region = code.partition("-")
        return f"{language}-{region.upper()}" if region else language

    def render_blocking(
        self,
        voice: str | SegmentPlan,
        text: str,
        boundary: str,
        pace: float,
        priority: int,
        canceled: Callable[[], bool],
    ) -> CachedAudio:
        """Audio for ``text`` read by a voice id, or as a document sentence's plan says."""
        future, key, engine_id = self._submit(voice, text, boundary, pace, priority)
        while True:
            try:
                return future.result(timeout=0.5)
            except TimeoutError:
                if canceled():
                    self._scheduler(engine_id).release(key)
                    raise

    async def render(
        self,
        voice: str | SegmentPlan,
        text: str,
        boundary: str,
        pace: float,
        priority: int,
        disconnected: Callable[[], Awaitable[bool]],
    ) -> CachedAudio:
        future, key, engine_id = self._submit(voice, text, boundary, pace, priority)
        wrapped = asyncio.wrap_future(future)
        while True:
            done, _ = await asyncio.wait({wrapped}, timeout=0.25)
            if done:
                try:
                    return wrapped.result()
                except AppError:
                    raise
                except Exception as exc:
                    log.exception("synthesis failed")
                    raise SynthesisError("Speech generation failed for this passage.") from exc
            if await disconnected():
                self._scheduler(engine_id).release(key)
                raise ClientGoneError

    async def segment_audio(
        self,
        document_id: str,
        index: int,
        voice_id: str,
        pace: float,
        priority: int,
        disconnected: Callable[[], Awaitable[bool]],
    ) -> tuple[CachedAudio, str | None]:
        text, boundary = self._documents.segment(document_id, index)
        # A stale prefetch or a player with no readable segments can still request a manual skip.
        ignored = (
            self._ignored_text.for_segment(document_id, index, text, manual_skip=True) if self._ignored_text else ()
        )
        plan = self.plan_segment(document_id, index, text, voice_id, ignored=ignored)
        audio = await self.render(plan, text, boundary, pace, priority, disconnected)
        return audio, audio.words_for(speech_text(text))

    def purge_voice(self, voice_id: str) -> int:
        return self._cache.purge_voice(voice_id)
