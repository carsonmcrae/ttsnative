# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: FastAPI application factory.

Scope: Builds services, registers routers, error handlers and the security middleware, runs
startup housekeeping (migrations, interrupted-job recovery, temp-file cleanup, engine warm-up) and
optionally serves the built web UI as static files with an SPA fallback.
Does NOT belong: Route logic (feature routers) or process launching (``cli.py``).
"""

from __future__ import annotations

import logging
import shutil
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from anyio import CapacityLimiter
from fastapi import APIRouter, FastAPI
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.types import ASGIApp

from ltts import __version__
from ltts.agent.operations import add_operations
from ltts.agent.state import AgentState
from ltts.config import Settings
from ltts.container import Services, build_services
from ltts.desktop_write_drain import DesktopWriteDrain
from ltts.discovery.router import router as discovery_router
from ltts.errors import NotFoundError, install_error_handlers
from ltts.lifecycle import on_desktop_shutdown
from ltts.security import SecurityMiddleware

log = logging.getLogger("ltts.app")
# Shown in the OpenAPI description (the interactive docs in development).
AUTHOR = "Carson McRae"
HOMEPAGE = "https://github.com/carsonmcrae/ttsnative"


def _housekeeping(services: Services) -> None:
    interrupted = services.jobs.recover()
    tmp = services.settings.resolved_data_dir / "tmp"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True, exist_ok=True)
    services.audio_cache.evict()
    orphans = services.exports.clean_orphans()
    log.info("startup housekeeping done", extra={"interrupted_jobs": interrupted, "removed_exports": orphans})


def _warm_up(services: Services) -> None:
    for engine in services.engines.all():
        try:
            engine.warm_up()
        # Warm-up is best effort; any error surfaces again on first use.
        except Exception:  # noqa: BLE001
            log.warning("engine warm-up failed", extra={"engine": engine.id})


def _mount_static(app: FastAPI, static_dir: Path) -> None:
    index = static_dir / "index.html"
    app.mount("/assets", StaticFiles(directory=static_dir / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str) -> Response:
        if path.startswith("api/"):
            raise NotFoundError("Unknown API endpoint.")
        candidate = (static_dir / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(static_dir.resolve()):
            return FileResponse(candidate)
        return FileResponse(index, headers={"Cache-Control": "no-cache"})


def create_app(
    settings: Settings | None = None,
    *,
    static_dir: Path | None = None,
    services: Services | None = None,
) -> FastAPI:
    settings = settings or Settings()
    services = services or build_services(settings)
    agent = AgentState(settings)
    drain: DesktopWriteDrain | None = None

    def finish_desktop_requests() -> None:
        services.custom_assistant.close()
        if drain is not None:
            drain.stop_and_wait()

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        log.info("starting", extra={"version": __version__})
        _housekeeping(services)
        if settings.warm_up_engines:
            threading.Thread(target=_warm_up, args=(services,), name="warm-up", daemon=True).start()
        agent.start()
        services.custom_assistant.start()
        services.manuscript_protection.start()
        try:
            with on_desktop_shutdown(finish_desktop_requests):
                yield
        finally:
            services.custom_assistant.close()
            services.manuscript_protection.close()
            agent.close()
        await services.lan.disable()  # stop listening on the network before anything else goes
        for engine in services.engines.all():
            engine.close()

    app = FastAPI(
        title="TTSNative API",
        description=f"The local API of TTSNative by {AUTHOR} ({HOMEPAGE}).",
        version=__version__,
        contact={"name": AUTHOR, "url": HOMEPAGE},
        license_info={"name": "MIT", "identifier": "MIT"},
        lifespan=lifespan,
        docs_url="/api/docs" if settings.env == "development" else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if settings.env != "production" else None,
    )
    app.state.services = services
    app.state.agent = agent
    app.state.error_reference_io = CapacityLimiter(1)
    install_error_handlers(app)

    _register_routes(app)
    if static_dir is not None:
        _mount_static(app, static_dir)
    app.add_middleware(SecurityMiddleware, settings=settings, lan=services.lan)
    if settings.agent_kind == "desktop":

        def with_drain(inner: ASGIApp) -> DesktopWriteDrain:
            nonlocal drain
            drain = DesktopWriteDrain(inner)
            return drain

        app.add_middleware(with_drain)
    services.lan.attach(app)  # LAN mode serves this same app, with the same checks
    return app


def _register_routes(app: FastAPI) -> tuple[APIRouter, ...]:
    """Mount the application routes and register explicitly supported agent operations."""
    from ltts.agent.router import _native
    from ltts.agent.router import reader_router as agent_reader_router
    from ltts.agent.router import router as agent_router
    from ltts.dictation import router as dictation_router
    from ltts.documents.details_router import router as details_router
    from ltts.documents.edit_router import router as document_edits_router
    from ltts.documents.ignored_text_router import router as ignored_text_router
    from ltts.documents.narration_rules_router import router as narration_rules_router
    from ltts.documents.router import router as documents_router
    from ltts.documents.router import simple_tts_router
    from ltts.documents.share import router as share_router
    from ltts.documents.shelf_router import router as shelf_router
    from ltts.documents.styling_router import router as styling_router
    from ltts.engines.router import router as engines_router
    from ltts.exports.router import router as exports_router
    from ltts.integrations_router import router as integrations_router
    from ltts.lan.router import router as lan_router
    from ltts.library.router import presets_router
    from ltts.library.router import router as catalog_router
    from ltts.local_assistant import router as assistant_router
    from ltts.manuscript_backup_router import router as manuscript_backup_router
    from ltts.manuscripts import router as manuscripts_router
    from ltts.media_router import router as media_router
    from ltts.optional_setup import router as setup_router
    from ltts.preferences import router as preferences_router
    from ltts.pronunciation.router import router as pronunciation_router
    from ltts.recovery_portable_router import router as portable_router
    from ltts.recovery_router import router as recovery_router
    from ltts.sfx.router import router as sfx_router
    from ltts.speech_api.router import router as speech_api_router
    from ltts.speech_api.settings_router import router as speech_api_settings_router
    from ltts.storage_router import router as storage_router
    from ltts.synthesis.router import router as audio_router
    from ltts.system import router as system_router
    from ltts.voices.designer_router import router as voice_designer_router
    from ltts.voices.router import router as voices_router
    from ltts.voices.sessions_router import router as voice_sessions_router

    routers = (
        system_router,
        documents_router,
        simple_tts_router,
        share_router,
        audio_router,
        engines_router,
        voices_router,
        voice_sessions_router,
        voice_designer_router,
        exports_router,
        preferences_router,
        pronunciation_router,
        styling_router,
        narration_rules_router,
        ignored_text_router,
        details_router,
        document_edits_router,
        shelf_router,
        catalog_router,
        presets_router,
        integrations_router,
        speech_api_settings_router,
        speech_api_router,
        lan_router,
        sfx_router,
        agent_router,
        agent_reader_router,
        discovery_router,
        storage_router,
        media_router,
        manuscripts_router,
        manuscript_backup_router,
        portable_router,
        recovery_router,
        assistant_router,
        setup_router,
        dictation_router,
    )
    for router in routers:
        app.include_router(router)
    add_operations(app, _native, routers)
    return routers
