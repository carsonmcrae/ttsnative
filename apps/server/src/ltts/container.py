# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Build and hold the application's service graph (manual dependency injection).

Scope: Constructs every service once per app from ``Settings`` and exposes them to routes through
the ``ServicesDep`` FastAPI dependency. Tests build their own container with custom settings.
Does NOT belong: Business logic or HTTP routes.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Annotated

from fastapi import Depends, Request

from ltts.common import MB
from ltts.custom_assistant_provider import CustomAssistantStore
from ltts.db import Database
from ltts.documents.bookmarks import BookmarkStore
from ltts.documents.casting import CastingStore
from ltts.documents.collections import CollectionStore
from ltts.documents.delivery import Sentence
from ltts.documents.details import DocumentDetailsStore
from ltts.documents.folders import FolderStore
from ltts.documents.ignored_text import IgnoredTextStore
from ltts.documents.repository import DocumentRepository
from ltts.documents.service import DocumentService
from ltts.documents.shelf import ShelfStore
from ltts.documents.speech_marks import MarkHooks, voice_finder
from ltts.documents.styling import StylingStore
from ltts.engines.registry import EngineRegistry
from ltts.exports.audiobookshelf import Audiobookshelf
from ltts.exports.service import ExportService
from ltts.jobs import JobManager
from ltts.lan.service import LanService
from ltts.library.catalog import Catalog, LibraryStores
from ltts.library.preset_service import PresetService, PresetStores
from ltts.library.presets import load_presets
from ltts.manuscript_backup import ManuscriptProtection
from ltts.modelstore.store import ModelStore
from ltts.pronunciation.store import PronunciationStore
from ltts.secrets import SecretStore
from ltts.sfx.store import SoundEffectStore
from ltts.speech_api.service import SpeechApi
from ltts.speech_api.store import SpeechApiStore
from ltts.storage_inventory import StorageInventory
from ltts.synthesis.cache import AudioCache
from ltts.synthesis.service import SynthesisService
from ltts.voices.blends import BLEND_ENGINE, PREFIX, BlendStore
from ltts.voices.designer import VoiceDesigner
from ltts.voices.profiles import CLONING_ENGINE, VoiceProfileService
from ltts.voices.sessions import VoiceSessionService
from ltts.voices.sharing import VoiceSharing
from ltts.voices.studio import StudioService
from ltts.voices.tuning import TuningService

if TYPE_CHECKING:
    from ltts.config import Settings
    from ltts.engines.base import Engine
    from ltts.preferences import PreferenceStore


EngineFactory = Callable[["Settings", "ModelStore"], list["Engine"]]


@dataclass
class Services:
    settings: Settings
    db: Database
    jobs: JobManager
    manuscript_protection: ManuscriptProtection
    document_repo: DocumentRepository
    document_service: DocumentService
    model_store: ModelStore
    engines: EngineRegistry
    audio_cache: AudioCache
    storage: StorageInventory
    synthesis: SynthesisService
    voices: VoiceProfileService
    blends: BlendStore
    lan: LanService
    voice_sessions: VoiceSessionService
    studio: StudioService
    tuning: TuningService
    voice_sharing: VoiceSharing
    voice_designer: VoiceDesigner
    exports: ExportService
    preferences: PreferenceStore
    pronunciations: PronunciationStore
    bookmarks: BookmarkStore
    styling: StylingStore
    ignored_text: IgnoredTextStore
    casting: CastingStore
    details: DocumentDetailsStore
    shelf: ShelfStore
    folders: FolderStore
    collections: CollectionStore
    catalog: Catalog
    presets: PresetService
    audiobookshelf: Audiobookshelf
    speech_api: SpeechApi
    sfx: SoundEffectStore
    custom_assistant: CustomAssistantStore


def build_services(
    settings: Settings,
    *,
    isolate_extraction: bool = True,
    engine_factory: EngineFactory | None = None,
) -> Services:
    """Wire the app. ``engine_factory`` lets tests substitute deterministic engines."""
    # Engines load heavy runtimes, and preferences imports this module for its routes: both stay lazy.
    from ltts.engines.chatterbox import ChatterboxEngine
    from ltts.engines.kokoro import KokoroEngine
    from ltts.engines.piper import RUSSIAN, PiperEngine
    from ltts.engines.qwen_designer import QwenDesignerEngine
    from ltts.preferences import PreferenceStore

    db = Database(settings.database_path)
    db.migrate()
    jobs = JobManager(db)
    details = DocumentDetailsStore(settings, db)
    sfx = SoundEffectStore(db)
    documents = DocumentRepository(db, details.ids_with_cover)
    store = ModelStore(
        settings.resolved_models_dir, reserve_mb=settings.min_free_disk_mb, bundled_dir=settings.bundled_models_dir
    )
    factory = engine_factory or (
        lambda s, m: [
            KokoroEngine(m, s),
            PiperEngine(m),
            PiperEngine(m, RUSSIAN),
            ChatterboxEngine(s, m),
            QwenDesignerEngine(s, m),
        ]
    )
    registry = EngineRegistry(factory(settings, store), jobs)
    cache = AudioCache(settings.path("cache", "audio"), db, settings.audio_cache_max_mb * MB)
    pronunciations = PronunciationStore(db)
    preferences = PreferenceStore(db)
    styling = StylingStore(
        db,
        lambda doc: [
            Sentence(s.index, s.paragraph_index, s.kind, s.text, section=s.section_index)
            for s in documents.segments_detail(doc)
        ],
        preferences.dialogue_words,
    )
    casting = CastingStore(db, styling, documents)
    synthesis = SynthesisService(registry, cache, documents, pronunciations.apply, styling, casting)
    speech_store = SpeechApiStore(db, lambda: {profile.voice_id for profile in voices.list_all()})

    def purge_voice(voice_id: str) -> int:
        purged = cache.purge_voice(voice_id)
        speech_store.prune_voices()  # a deleted custom voice loses its speech API permission
        return purged

    voices = VoiceProfileService(settings, db, purge_voice)
    registry.attach_custom_voices(voices.resolve, lambda: voices.as_voices(registry.is_ready))
    blends = BlendStore(db, lambda: registry.get(BLEND_ENGINE).voices(), cache.purge_voice)
    registry.attach_voices(PREFIX, blends.resolve, lambda: blends.as_voices(lambda: registry.is_ready(BLEND_ENGINE)))
    sessions = VoiceSessionService(settings, db, jobs)
    studio = StudioService(sessions, voices, jobs, lambda: registry.voice_builder(CLONING_ENGINE))
    marks = MarkHooks(voice_finder(lambda: [(v.id, v.name) for v in registry.voices()]), styling.annotate)
    document_service = DocumentService(settings, documents, isolate=isolate_extraction, marks=marks)
    shelf = ShelfStore(db)
    secrets = SecretStore(settings.path("secrets"))
    return Services(
        settings=settings,
        db=db,
        jobs=jobs,
        manuscript_protection=ManuscriptProtection(settings, db),
        document_repo=documents,
        document_service=document_service,
        model_store=store,
        engines=registry,
        audio_cache=cache,
        storage=StorageInventory(settings, db),
        synthesis=synthesis,
        voices=voices,
        blends=blends,
        lan=LanService(db, certfile=settings.lan_certfile, keyfile=settings.lan_keyfile),
        voice_sessions=sessions,
        studio=studio,
        tuning=TuningService(voices, jobs, lambda: registry.voice_tuner(CLONING_ENGINE)),
        voice_sharing=VoiceSharing(settings, voices),
        voice_designer=VoiceDesigner(settings, jobs, registry, voices),
        exports=ExportService(settings, jobs, documents, synthesis, details, db),
        preferences=preferences,
        pronunciations=pronunciations,
        bookmarks=BookmarkStore(db),
        styling=styling,
        ignored_text=styling.ignored_text,
        casting=casting,
        details=details,
        shelf=shelf,
        folders=FolderStore(db),
        collections=CollectionStore(db),
        catalog=Catalog(settings, db, LibraryStores(document_service, documents, details, shelf)),
        presets=PresetService(
            db,
            PresetStores(casting, sfx),
            lambda doc: [(s.index, s.text) for s in documents.segments_detail(doc)],
            lambda: {voice.id for voice in registry.voices() if voice.available},
            load_presets(),
        ),
        audiobookshelf=Audiobookshelf(db, secrets),
        speech_api=SpeechApi(settings, speech_store, synthesis, registry),
        sfx=sfx,
        custom_assistant=CustomAssistantStore(secrets),
    )


def get_services(request: Request) -> Services:
    services: Services = request.app.state.services
    return services


ServicesDep = Annotated[Services, Depends(get_services)]
