# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Create, list, update and permanently delete local custom voice profiles.

Scope: Quick voices: validates an uploaded reference recording (container, channels, sample rate,
duration), runs the quality checks (and suggests a cleanup), requires explicit consent, applies the
chosen cleanup, trims and normalises the clip, and stores only that reference WAV plus metadata under
``data/voices/<id>/``; previews a cleanup on a recording. Studio voices: stores a
finished session's chosen take, its built voice file, its speaking styles (``styles.py``) and the
session's takes there. Shared voices (imported ``.ttsvoice`` packages, ``sharing.py``) store the
built voice, its styles, a short reference and where it came from. All have a delivery (sampling
preset) that is part of the audio cache revision, as are a studio voice's styles and the fine-tuned adapter it may
keep (trained here on its takes, ``tuning.py``; one may also wait to be compared). Nothing leaves the machine.
Deleting a profile removes its recordings, metadata and all audio made with it.
Does NOT belong: Cloning inference (engine) or HTTP parsing (``router.py``).
"""

from __future__ import annotations

import json
import logging
import shutil
import sqlite3
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal

import numpy as np
import soundfile as sf
from pydantic import Field

from ltts.audio import encode_wav, normalize_peak, read_audio, trim_silence
from ltts.common import ApiModel, new_id, utc_now
from ltts.config import Settings
from ltts.db import Database
from ltts.engines.base import Delivery, VoiceInfo, VoiceSpec
from ltts.errors import AppError, ConflictError, NotFoundError, UnsupportedDocumentError
from ltts.voices.adapters import TuningCandidate, kept_adapter, replace_adapter, waiting_candidate
from ltts.voices.cleanup import Cleanup, RecordingCheck, apply_cleanup, suggest_cleanup
from ltts.voices.designed_profile import stage_designed_reference
from ltts.voices.profile_catalog import DEFAULT_STORAGE_COPY, SHARED, catalog_voices, storage_copy
from ltts.voices.quality import QualityReport, analyze
from ltts.voices.styles import styles_in, styles_revision

log = logging.getLogger("ltts.voices")
CLONING_ENGINE = "chatterbox"
MAX_STORED_S = 30.0
# Stored with each profile, so changing the wording never rewrites what an existing voice was created under.
CONSENT_STATEMENT = (
    "I am the person speaking in this recording, or I have their explicit permission to create and use a "
    "synthetic copy of their voice (for a child, a parent's or guardian's; for someone who has died, their "
    "estate's). I won't use it to impersonate or "
    "deceive anyone, to pass generated speech off as a real recording, or in any way that breaks the law or "
    "someone's rights."
)
_FORMATS = {"WAV", "FLAC", "OGG"}
VoiceKind = Literal["quick", "studio"]
REFERENCE_FILE = "reference.wav"  # the playable reference recording in every profile's folder
_COLUMNS = (
    "id",
    "name",
    "engine_id",
    "duration_s",
    "sample_rate",
    "quality_json",
    "consent_statement",
    "consented_at",
    "source",
    "created_at",
    "kind",
    "delivery",
    "voice_file",
)
_INSERT = (
    "INSERT INTO voice_profiles (id, name, engine_id, duration_s, sample_rate, quality_json, consent_statement, "
    "consented_at, source, created_at, kind, delivery, voice_file) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
)


class VoiceProfileOut(ApiModel):
    id: str
    voice_id: str
    name: str
    engine_id: str
    duration_s: float
    sample_rate: int
    quality: QualityReport
    consented_at: str | None
    source: str
    created_at: str
    kind: Literal["quick", "studio", "designed"] = "quick"
    delivery: Delivery = "natural"
    stores: str = DEFAULT_STORAGE_COPY
    # A studio voice's speaking styles (narration, question, lively, dialogue).
    styles: list[str] = Field(default_factory=list)
    can_refine: bool = False  # a studio voice that kept its takes can (re)build its styles from them
    has_previous_styles: bool = False  # the styles before the last rebuild are kept and can be brought back
    can_tune: bool = False  # ...and be fine-tuned on them
    fine_tuned: bool = False  # it speaks with a fine-tuned adapter the owner kept
    tuning: TuningCandidate | None = None  # a fine-tune waiting to be compared and kept or discarded


@dataclass(frozen=True, slots=True)
class StudioVoice:
    """A finished studio session, ready to become a profile."""

    name: str
    reference: Path  # the chosen take, kept as the profile's playable reference recording
    voice: Path  # the built voice file
    takes: Path  # the session's takes folder, moved under the profile
    quality: QualityReport
    speech_s: float
    delivery: Delivery
    styles: Path | None = None  # the session's style prompts, moved under the profile


@dataclass(frozen=True, slots=True)
class SharedVoice:
    """A checked voice package, ready to become a profile."""

    name: str
    kind: VoiceKind
    delivery: Delivery
    duration_s: float
    reference: Path
    voice: Path | None  # the built voice (studio voices)
    styles: Path | None  # its speaking styles
    origin: dict[str, object]  # the package's manifest: who made it, when, and under what consent


class ReferenceQualityError(AppError):
    status_code = 422
    code = "reference_quality"


def _decode(path: Path, max_seconds: float) -> tuple[np.ndarray, int]:
    try:
        info = sf.info(str(path))
    except (sf.LibsndfileError, RuntimeError) as exc:
        raise UnsupportedDocumentError(
            "That audio file couldn't be read. Use WAV, FLAC or OGG (the app converts other formats for you).",
            code="unsupported_audio",
        ) from exc
    if info.format not in _FORMATS or info.channels > 2 or not 16_000 <= info.samplerate <= 48_000:
        raise UnsupportedDocumentError("Use a mono or stereo WAV/FLAC/OGG at 16–48 kHz.", code="unsupported_audio")
    if info.frames / info.samplerate > max_seconds:
        raise ReferenceQualityError(
            f"The recording is longer than {max_seconds:.0f} seconds. Use a shorter recording.",
            code="too_long",
        )
    return read_audio(path)


def decode_recording(path: Path, max_seconds: float) -> tuple[np.ndarray, int]:
    """Read an uploaded recording after checking its container, channels, rate and length."""
    return _decode(path, max_seconds)


class VoiceProfileService:
    def __init__(self, settings: Settings, db: Database, purge_audio: Callable[[str], int]):
        self._settings = settings
        self._db = db
        self._purge_audio = purge_audio

    @property
    def root(self) -> Path:
        return self._settings.path("voices")

    def reference_path(self, profile_id: str) -> Path:
        return self.root / profile_id / REFERENCE_FILE

    def takes_dir(self, profile_id: str) -> Path:
        return self.root / profile_id / "takes"

    def styles_dir(self, profile_id: str) -> Path:
        return self.root / profile_id / "styles"

    def previous_styles_dir(self, profile_id: str) -> Path:
        return self.root / profile_id / "styles.previous"

    def restore_styles(self, profile_id: str) -> VoiceProfileOut:
        """Swap a voice's styles with the ones it had before its last rebuild (doing it again swaps back)."""
        self.get(profile_id)
        current, previous = self.styles_dir(profile_id), self.previous_styles_dir(profile_id)
        if not previous.is_dir():
            raise ConflictError("This voice has no earlier expression to go back to.", code="no_previous_styles")
        swap = current.with_name("styles.swap")
        shutil.rmtree(swap, ignore_errors=True)
        if current.is_dir():
            current.rename(swap)
        previous.rename(current)
        if swap.is_dir():
            swap.rename(previous)
        else:
            previous.mkdir()  # it had no styles: going forward again means having none
        self.styles_changed(profile_id)
        return self.get(profile_id)

    def styles_changed(self, profile_id: str) -> None:
        """A voice's styles or adapter changed: free the audio made before (it can't be served again)."""
        self._purge_audio(f"custom:{profile_id}")

    def tuning_dir(self, profile_id: str) -> Path:
        return self.root / profile_id / "tuning"

    def adapter_path(self, profile_id: str) -> Path | None:
        return kept_adapter(self.root / profile_id)

    def set_adapter(self, profile_id: str, source: Path | None) -> None:
        """Give the voice the adapter at ``source``, or none; audio made before is freed."""
        replace_adapter(self.root / profile_id, source)
        self._purge_audio(f"custom:{profile_id}")

    def tuning_candidate(self, profile_id: str) -> TuningCandidate | None:
        return waiting_candidate(self.tuning_dir(profile_id))

    def analyze_file(self, path: Path) -> RecordingCheck:
        samples, rate = _decode(path, self._settings.max_voice_reference_s)
        report = analyze(trim_silence(samples, rate), rate)
        # The untrimmed recording: its pauses show the background the cleanup is suggested for.
        return RecordingCheck(report=report, suggested=suggest_cleanup(report, samples, rate))

    def cleanup_preview(self, path: Path, cleanup: Cleanup) -> bytes:
        """A recording with ``cleanup`` applied, as WAV, to compare with the original."""
        samples, rate = _decode(path, self._settings.max_voice_reference_s)
        return encode_wav(apply_cleanup(samples, rate, cleanup), rate)

    def _check_can_create(self, consent: bool) -> None:
        if not consent:
            raise ConflictError(
                "Confirm you have permission to use this voice before creating a profile.",
                code="consent_required",
            )
        with self._db.connect() as conn:
            self._check_capacity(conn)

    def _check_capacity(self, conn: sqlite3.Connection) -> None:
        if conn.execute("SELECT COUNT(*) FROM voice_profiles").fetchone()[0] >= self._settings.max_voice_profiles:
            raise ConflictError("You've reached the maximum number of custom voices.", code="voice_limit")

    def _record(self, conn: sqlite3.Connection, row: dict[str, object]) -> None:
        now = utc_now()
        values: dict[str, object] = {"engine_id": CLONING_ENGINE, "consent_statement": CONSENT_STATEMENT}
        values |= {"consented_at": now}
        values |= {"created_at": now, **row}
        conn.execute(_INSERT, [values.get(column) for column in _COLUMNS])

    def _insert(self, row: dict[str, object]) -> None:
        with self._db.connect() as conn:
            self._record(conn, row)

    def _new_folder(self, speech: np.ndarray, rate: int) -> tuple[str, Path, np.ndarray]:
        """A new profile id and folder holding its playable reference recording (normalised, at most 30 s)."""
        clip = normalize_peak(speech[: int(MAX_STORED_S * rate)], -1.0)
        profile_id = new_id()
        folder = self.root / profile_id
        folder.mkdir(parents=True)
        sf.write(str(folder / REFERENCE_FILE), clip, rate, subtype="PCM_16")
        return profile_id, folder, clip

    def create(
        self, path: Path, name: str, consent: bool, source: str, cleanup: Cleanup | None = None
    ) -> VoiceProfileOut:
        self._check_can_create(consent)
        samples, rate = _decode(path, self._settings.max_voice_reference_s)
        trimmed = trim_silence(samples, rate)
        report = analyze(trimmed, rate)
        if not report.ok:
            raise ReferenceQualityError(
                "The recording didn't pass the quality checks.",
                details={"report": report.model_dump(by_alias=True)},
            )
        if cleanup is not None and cleanup.active:
            # Cleaned before trimming, so noise reduction learns the background from the pauses.
            trimmed = trim_silence(apply_cleanup(samples, rate, cleanup), rate)
        profile_id, _, clip = self._new_folder(trimmed, rate)
        self._insert(
            {
                "id": profile_id,
                "name": name,
                "duration_s": round(len(clip) / rate, 2),
                "sample_rate": rate,
                "quality_json": report.model_dump_json(by_alias=True),
                "source": source,
                "kind": "quick",
                "delivery": "natural",
            }
        )
        return self._created(profile_id, source)

    def create_studio(self, voice: StudioVoice, consent: bool) -> VoiceProfileOut:
        """Turn a finished session into a profile; the session's files move under the profile's folder."""
        self._check_can_create(consent)
        samples, rate = read_audio(voice.reference)
        profile_id, folder, _ = self._new_folder(trim_silence(samples, rate), rate)
        voice_file = f"voice-{new_id()[:12]}.safetensors"
        shutil.move(voice.voice, folder / voice_file)
        shutil.move(voice.takes, folder / "takes")
        if voice.styles is not None and voice.styles.is_dir():
            shutil.move(voice.styles, folder / "styles")
        self._insert(
            {
                "id": profile_id,
                "name": voice.name,
                "duration_s": round(voice.speech_s, 1),
                "sample_rate": rate,
                "quality_json": voice.quality.model_dump_json(by_alias=True),
                "source": "studio",
                "kind": "studio",
                "delivery": voice.delivery,
                "voice_file": voice_file,
            }
        )
        return self._created(profile_id, "studio")

    def create_shared(self, voice: SharedVoice, consent: bool) -> VoiceProfileOut:
        """Save a checked voice package as a new profile, under the importer's own consent."""
        self._check_can_create(consent)
        samples, rate = read_audio(voice.reference)
        profile_id, folder, _ = self._new_folder(samples, rate)
        voice_file = None
        if voice.voice is not None:
            voice_file = f"voice-{new_id()[:12]}.safetensors"
            shutil.move(voice.voice, folder / voice_file)
        if voice.styles is not None:
            shutil.move(voice.styles, folder / "styles")
        (folder / "origin.json").write_text(json.dumps(voice.origin, indent=2), encoding="utf-8")
        quality = analyze(trim_silence(samples, rate), rate)
        self._insert(
            {
                "id": profile_id,
                "name": voice.name,
                "duration_s": round(voice.duration_s, 1),
                "sample_rate": rate,
                "quality_json": quality.model_dump_json(by_alias=True),
                "source": SHARED,
                "kind": voice.kind if voice_file else "quick",
                "delivery": voice.delivery,
                "voice_file": voice_file,
            }
        )
        return self._created(profile_id, SHARED)

    def create_designed(self, profile_id: str, name: str, reference: Path, transcript: str) -> VoiceProfileOut:
        """Keep an entire generated reference with its matching text. A retried save reuses the profile."""
        with TemporaryDirectory(dir=self._settings.path("tmp"), prefix="voice-profile-") as workspace:
            stage = Path(workspace) / "profile"
            stage.mkdir()
            metadata = stage_designed_reference(reference, stage / REFERENCE_FILE, transcript)
            folder = self.root / profile_id
            published = False
            try:
                with self._db.connect() as conn:
                    conn.execute("BEGIN IMMEDIATE")
                    existing = conn.execute("SELECT * FROM voice_profiles WHERE id = ?", (profile_id,)).fetchone()
                    if existing:
                        return self._row(existing)
                    self._check_capacity(conn)
                    self._record(conn, {"id": profile_id, "name": name, **metadata})
                    stage.rename(folder)
                    published = True
            except BaseException:
                if published:
                    shutil.rmtree(folder, ignore_errors=True)
                raise
        return self._created(profile_id, "designed")

    def _created(self, profile_id: str, source: str) -> VoiceProfileOut:
        log.info("voice profile created", extra={"profile_id": profile_id, "source": source})
        return self.get(profile_id)

    def shareable_files(self, profile_id: str) -> tuple[VoiceProfileOut, str, dict[str, Path]]:
        """What a shared copy of the voice holds (never the session takes), and its consent statement."""
        profile = self.get(profile_id)
        if profile.kind == "designed":
            raise ConflictError("Keep designed voices in a portable library backup.", code="designer_share_unsupported")
        with self._db.connect() as conn:
            row = conn.execute(
                "SELECT consent_statement, voice_file FROM voice_profiles WHERE id = ?", (profile_id,)
            ).fetchone()
        files = {REFERENCE_FILE: self.reference_path(profile_id)}
        if row["voice_file"]:
            files["voice.safetensors"] = self.root / profile_id / row["voice_file"]
            files |= {
                f"styles/{name}.safetensors": path for name, path in styles_in(self.styles_dir(profile_id)).items()
            }
        if not all(path.is_file() for path in files.values()):
            raise NotFoundError("This voice's files are missing, so it can't be shared.", code="voice_not_found")
        return profile, row["consent_statement"], files

    def _row(self, r: sqlite3.Row) -> VoiceProfileOut:
        has_takes = r["kind"] == "studio" and self.takes_dir(r["id"]).is_dir()
        tuned = r["kind"] != "designed" and bool(r["voice_file"]) and self.adapter_path(r["id"]) is not None
        return VoiceProfileOut(
            id=r["id"],
            voice_id=f"custom:{r['id']}",
            name=r["name"],
            engine_id=r["engine_id"],
            duration_s=r["duration_s"],
            sample_rate=r["sample_rate"],
            quality=QualityReport.model_validate(json.loads(r["quality_json"])),
            consented_at=r["consented_at"] or None,
            source=r["source"],
            created_at=r["created_at"],
            kind=r["kind"],
            delivery=r["delivery"],
            stores=storage_copy(r["source"], r["kind"], tuned=tuned),
            styles=list(styles_in(self.styles_dir(r["id"]))),
            can_refine=has_takes,
            has_previous_styles=self.previous_styles_dir(r["id"]).is_dir(),
            can_tune=has_takes and bool(r["voice_file"]),
            fine_tuned=tuned,
            tuning=self.tuning_candidate(r["id"]) if has_takes else None,
        )

    def list_all(self) -> list[VoiceProfileOut]:
        with self._db.connect() as conn:
            rows = conn.execute("SELECT * FROM voice_profiles ORDER BY created_at DESC").fetchall()
        return [self._row(row) for row in rows]

    def get(self, profile_id: str) -> VoiceProfileOut:
        with self._db.connect() as conn:
            row = conn.execute("SELECT * FROM voice_profiles WHERE id = ?", (profile_id,)).fetchone()
        if row is None:
            raise NotFoundError("That voice profile no longer exists.", code="voice_not_found")
        return self._row(row)

    def update(self, profile_id: str, *, name: str | None = None, delivery: Delivery | None = None) -> VoiceProfileOut:
        current = self.get(profile_id)
        if current.kind == "designed" and delivery is not None:
            raise ConflictError("Voice Designer profiles keep their own delivery.", code="voice_source_unsupported")
        with self._db.connect() as conn:
            conn.execute(
                "UPDATE voice_profiles SET name = ?, delivery = ? WHERE id = ?",
                (name or current.name, delivery or current.delivery, profile_id),
            )
        if delivery and delivery != current.delivery:
            # Audio made with the old delivery can never be served again (it's in the cache revision).
            self._purge_audio(current.voice_id)
        return self.get(profile_id)

    def delete(self, profile_id: str) -> None:
        self.get(profile_id)
        shutil.rmtree(self.root / profile_id, ignore_errors=True)
        with self._db.connect() as conn:
            conn.execute("DELETE FROM voice_profiles WHERE id = ?", (profile_id,))
            voice_id = f"custom:{profile_id}"
            conn.execute("UPDATE progress SET voice_id = NULL WHERE voice_id = ?", (voice_id,))
            # Sentences and dialogue it read go back to the reading voice.
            conn.execute("DELETE FROM segment_annotations WHERE kind = 'voice' AND value = ?", (voice_id,))
            conn.execute("DELETE FROM document_characters WHERE voice_id = ?", (voice_id,))
            conn.execute("UPDATE document_cast SET dialogue_voice_id = NULL WHERE dialogue_voice_id = ?", (voice_id,))
        purged = self._purge_audio(f"custom:{profile_id}")
        log.info("voice profile deleted", extra={"profile_id": profile_id, "purged_audio": purged})

    # -- registry hooks ----------------------------------------------------
    def resolve(self, profile_id: str) -> tuple[str, VoiceSpec, str]:
        profile = self.get(profile_id)
        path = self.reference_path(profile_id)
        if not path.is_file():
            raise NotFoundError("This voice's reference recording is missing.", code="voice_not_found")
        with self._db.connect() as conn:
            voice_file = conn.execute("SELECT voice_file FROM voice_profiles WHERE id = ?", (profile_id,)).fetchone()[0]
        conditioning = self.root / profile_id / voice_file if voice_file else None
        if conditioning is not None and not conditioning.is_file():
            raise NotFoundError("This voice's built voice file is missing.", code="voice_not_found")
        has_voice_file = conditioning is not None and profile.kind != "designed"
        styles = styles_in(self.styles_dir(profile_id)) if has_voice_file else {}
        adapter = self.adapter_path(profile_id) if has_voice_file else None
        # A quick voice with the default delivery keeps its original revision, so its cached audio stays valid.
        parts = [
            profile.created_at,
            voice_file or "",
            "" if profile.delivery == "natural" else profile.delivery,
            styles_revision(styles),
            adapter.stem if adapter else "",  # adapter-<id>: a new id each time one is kept
        ]
        spec = VoiceSpec(
            key=f"profile:{profile_id}",
            reference_path=path,
            conditioning_path=conditioning,
            delivery=profile.delivery,
            styles=tuple(styles.items()),
            adapter_path=adapter,
        )
        return profile.engine_id, spec, "|".join(part for part in parts if part)

    def as_voices(self, engine_ready: Callable[[str], bool]) -> list[VoiceInfo]:
        return catalog_voices(self.list_all(), engine_ready)
