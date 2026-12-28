# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Tests for the audio the local speech API makes.

Scope: Every response format with its content type (decoded back), long input split into sentences
and joined, cached sentences reused, the pronunciation dictionary applied and private-use characters
removed, strict validation (types, ranges, formats, voice and model names, JSON only, input and body
limits, extra fields ignored), clear errors for unknown voices and models, one synthesis at a time,
the time limit, a client that disconnects, and logs that never hold the token or the text (checked at
debug and normal levels on what the log handler writes, with proof that the check catches a leak).
Does NOT belong: Access, tokens and settings (test_speech_api.py).
"""

from __future__ import annotations

import asyncio
import io
import logging
import sys
import threading
from collections.abc import Sequence
from uuid import UUID

import httpx
import numpy as np
import pytest
import soundfile as sf
from fastapi.testclient import TestClient

from conftest import FakeEngine
from ltts import errors
from ltts.config import Settings
from ltts.logging_setup import KeyValueFormatter
from ltts.speech_api import router as speech_router
from ltts.speech_api.guard import bearer
from ltts.speech_api.schemas import SpeechRequest
from ltts.speech_api.service import encode_clips
from ltts.synthesis.service import ClientGoneError
from speech_api_support import auth, error_code, gated, program, raw, speak, switch_on

FORMATS = [("mp3", "audio/mpeg"), ("opus", "audio/ogg"), ("flac", "audio/flac"), ("wav", "audio/wav")]


def test_each_format_has_its_content_type_and_decodes(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    token = switch_on(client)
    caller = program(client)
    for audio_format, content_type in FORMATS:
        response = speak(caller, token, response_format=audio_format)
        assert response.status_code == 200 and response.headers["content-type"] == content_type
        samples, rate = sf.read(io.BytesIO(response.content))
        assert rate == 24_000 and len(samples) > rate // 2
        assert float(response.headers["x-audio-duration"]) > 0.5 and response.headers["x-sample-rate"] == "24000"
    pcm = speak(caller, token, response_format="pcm")
    assert pcm.headers["content-type"] == "audio/pcm" and len(pcm.content) % 2 == 0
    assert len(pcm.content) // 2 == round(float(pcm.headers["x-audio-duration"]) * 24_000)
    assert speak(caller, token).headers["content-type"] == "audio/mpeg"  # MP3 unless asked otherwise, as OpenAI
    assert [call[0] for call in engines["kokoro"].calls] == ["Hello there.", "How are you?"]  # then from the cache


def test_long_input_is_read_sentence_by_sentence_and_joined(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    token = switch_on(client)
    text = "First sentence here. Second one follows!\n\nA new paragraph starts. Then " + "a clause, " * 60 + "the end."
    response = speak(program(client), token, input=text, response_format="wav", speed=1.25)
    assert response.status_code == 200
    spoken = [call[0] for call in engines["kokoro"].calls]
    assert spoken[:3] == ["First sentence here.", "Second one follows!", "A new paragraph starts."]
    assert len(spoken) >= 5 and all(len(part) <= 360 for part in spoken)
    assert all(call[2] == 1.25 for call in engines["kokoro"].calls)
    least = sum(max(0.2, len(part) / 30) / 1.25 for part in spoken)
    assert sf.info(io.BytesIO(response.content)).duration > least


def test_input_is_cleaned_and_read_with_the_pronunciation_dictionary(
    client: TestClient, engines: dict[str, FakeEngine]
) -> None:
    client.post("/api/pronunciations", json={"word": "Kael", "sayAs": "Kale"})
    token = switch_on(client)
    marked = f"Kael{chr(0x100000)} waved{chr(0xF0001)}. Goodbye."
    assert speak(program(client), token, input=marked).status_code == 200
    assert [call[0] for call in engines["kokoro"].calls] == ["Kale waved.", "Goodbye."]


def test_requests_are_validated_strictly(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    token = switch_on(client)
    caller = program(client)
    invalid = [
        ({"speed": "1"}, "speed"),
        ({"speed": 3}, "speed"),
        ({"speed": 0.25}, "speed"),
        ({"input": 5}, "input"),
        ({"input": ""}, "input"),
        ({"response_format": "aac"}, "response_format"),
        ({"voice": "../../etc/passwd"}, "voice"),
        ({"voice": "C:/voices/me.wav"}, "voice"),
        ({"model": "http://example.com/model"}, "model"),
        ({"model": None}, "model"),
    ]
    for fields, name in invalid:
        response = speak(caller, token, **fields)
        assert response.status_code == 422 and response.json()["error"]["details"]["fields"] == [name], fields
    assert speak(caller, token, speed=1, instructions="Whisper.", stream_format="audio").status_code == 200
    assert engines["kokoro"].calls[-1][2] == 1.0

    assert raw(caller, token, b"{not json").status_code == 422
    assert raw(caller, token, b'{"input": "\\udcff"}').status_code == 422  # a lone surrogate
    for content_type in ("text/plain", "application/x-www-form-urlencoded", None):
        refused = raw(caller, token, b"{}", content_type)
        assert refused.status_code == 415 and error_code(refused) == "unsupported_media_type"
    assert raw(caller, token, b'{"model": "ttsnative"}', "Application/JSON; charset=utf-8").status_code == 422


def test_input_and_body_limits(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    token = switch_on(client)
    caller = program(client)
    too_long = speak(caller, token, input="a " * 2_001)
    assert too_long.status_code == 422 and error_code(too_long) == "input_too_long"
    assert too_long.json()["error"]["details"] == {"limitChars": 4_000}
    huge = b'{"model": "ttsnative", "voice": "kokoro:alpha", "input": "' + b"x" * 70_000 + b'"}'
    declared = raw(caller, token, huge)
    assert declared.status_code == 413 and error_code(declared) == "payload_too_large"
    streamed = caller.post(
        "/v1/audio/speech", content=iter([huge]), headers=auth(token) | {"Content-Type": "application/json"}
    )  # sent without a Content-Length, so the limit applies while reading
    assert streamed.status_code == 413
    assert error_code(speak(caller, token, input="Go now. " * 201)) == "too_many_sentences"
    for empty in (f"{chr(0x100000)} {chr(0xF0001)}", "   ", "\n\n"):
        assert error_code(speak(caller, token, input=empty)) == "empty_input"
    assert engines["kokoro"].calls == []


def test_unknown_voices_and_models_get_clear_errors(client: TestClient, engines: dict[str, FakeEngine]) -> None:
    token = switch_on(client)
    caller = program(client)
    for voice in ("whisper", "kokoro:nope", "nope:alpha"):
        unknown = speak(caller, token, voice=voice)
        assert unknown.status_code == 404 and error_code(unknown) == "voice_not_found"
        assert "/v1/voices" in unknown.json()["error"]["message"]
    model = speak(caller, token, model="whisper-1")
    assert model.status_code == 404 and error_code(model) == "model_not_found"
    mismatch = speak(caller, token, model="kokoro", voice="chatterbox:alpha")
    assert mismatch.status_code == 422 and error_code(mismatch) == "model_voice_mismatch"
    for name in ("kokoro", "tts-1", "tts-1-hd", "gpt-4o-mini-tts"):
        assert speak(caller, token, model=name).status_code == 200
    engines["kokoro"].ready = False
    missing = speak(caller, token)
    assert missing.status_code == 503 and error_code(missing) == "engine_not_installed"


def test_only_one_request_is_synthesised_at_a_time(settings: Settings) -> None:
    web, engine, _services = gated(settings)
    token = switch_on(web)
    results: dict[str, httpx.Response] = {}
    worker = threading.Thread(target=lambda: results.update(first=speak(program(web), token, input="Hold on.")))
    worker.start()
    assert engine.entered.wait(10)
    busy = speak(program(web), token, input="Me too.")
    assert busy.status_code == 429 and error_code(busy) == "speech_busy" and busy.headers["retry-after"] == "2"
    assert web.get("/api/speech-api").json()["usage"]["inProgress"] is True
    engine.release.set()
    worker.join(10)
    assert results["first"].status_code == 200
    assert [call[0] for call in engine.calls] == ["Hold on."]
    assert speak(program(web), token, input="Me too.").status_code == 200


def test_a_request_that_takes_too_long_answers_504(settings: Settings) -> None:
    web, engine, services = gated(settings)
    token = switch_on(web)
    services.speech_api.settings = settings.model_copy(update={"speech_api_timeout_s": 0.3})
    slow = speak(program(web), token, input="This takes a while.")
    assert slow.status_code == 504 and error_code(slow) == "timeout"
    engine.release.set()
    services.speech_api.settings = settings  # the usual timeout: 0.3 s is too tight for a slow CI runner
    assert speak(program(web), token, input="This takes a while.").status_code == 200
    assert services.speech_api.usage.snapshot().requests == 1


def test_a_client_that_disconnects_releases_its_work(settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    web, engine, services = gated(settings)
    api = services.speech_api
    request = SpeechRequest(model="ttsnative", voice="kokoro:alpha", input="Bye now.")

    async def gone() -> bool:
        return True

    with pytest.raises(ClientGoneError):
        asyncio.run(api.speak(request, api.sentences(request.input), gone))
    engine.release.set()
    assert api.usage.snapshot().requests == 0 and not api.usage.snapshot().in_progress

    async def vanish(*_args: object) -> None:
        raise ClientGoneError

    token = switch_on(web)
    monkeypatch.setattr(api, "speak", vanish)
    assert speak(program(web), token).status_code == 499


def test_clips_are_joined_at_one_rate() -> None:
    tone = np.full(2_205, 0.1, dtype=np.float32)
    assert encode_clips([(tone, 22_050)], "opus").sample_rate == 24_000  # Opus can't use 22.05 kHz
    assert encode_clips([(tone, 22_050)], "pcm").sample_rate == 24_000  # raw PCM is always 24 kHz
    wav = encode_clips([(tone, 22_050), (tone, 44_100)], "wav")
    assert wav.sample_rate == 22_050 and wav.duration_s == pytest.approx(0.15, abs=0.001)
    assert sf.info(io.BytesIO(wav.body)).samplerate == 22_050


def emitted(records: Sequence[logging.LogRecord]) -> str:
    """What the server's log handler writes for these records (``KeyValueFormatter``): the message, every
    extra field, any traceback, plus any stack. A record's own bookkeeping (its clock, thread and process
    numbers, source file) is not request data, and its digits can spell any short number by chance."""
    formatter = KeyValueFormatter()
    return "\n".join(f"{formatter.format(record)} {record.stack_info or ''}" for record in records)


def assert_kept_out(records: Sequence[logging.LogRecord], *secrets: str) -> None:
    logged = emitted(records)
    for secret in secrets:
        if secret in logged:
            # A rewritten pytest assertion would print both the token and the captured log.
            raise AssertionError("Private speech data reached the log")


# DEBUG captures every logger (more than the app's development mode, which quiets HTTP libraries); INFO is production.
@pytest.mark.parametrize("level", [logging.DEBUG, logging.INFO], ids=["debug", "info"])
def test_logs_never_hold_the_token_or_the_text(
    client: TestClient, caplog: pytest.LogCaptureFixture, level: int, monkeypatch: pytest.MonkeyPatch
) -> None:
    # A random public error ID can contain 4321 by chance. Keep checking every byte of the emitted log.
    public_id = UUID(int=1, version=4)
    monkeypatch.setattr(errors, "uuid4", lambda: public_id)
    caplog.set_level(level)
    token = switch_on(client)
    secret = "My bank PIN is 4321."
    success = speak(program(client), token, input=secret)
    denied = speak(program(client), token + "x", input=secret)
    invalid = speak(program(client), token, input=secret, speed="fast")
    assert success.status_code == 200
    assert denied.status_code == 401
    assert invalid.status_code == 422
    reference = f"TTS-{public_id.hex[:16]}"
    assert invalid.headers["X-Error-ID"] == reference
    assert_kept_out(caplog.records, token, "4321", "PIN")
    logged = emitted(caplog.records)
    assert all(marker in logged for marker in ("speech api request served", "chars=20", reference))


def leaked_record(where: str, secret: str) -> logging.LogRecord:
    record = logging.makeLogRecord({"name": "ltts.speech_api", "msg": "speech api request served"})
    match where:
        case "message":
            record.msg = f"speech api request served for {secret}"
        case "argument":
            record.msg, record.args = "speech api request served for %s", (secret,)
        case "extra field":
            record.__dict__["authorization"] = f"Bearer {secret}"
        case "traceback":
            try:
                raise ValueError(secret)
            except ValueError:
                record.exc_info = sys.exc_info()
        case _:
            record.stack_info = f"Stack (most recent call last): token = {secret!r}"
    return record


@pytest.mark.parametrize("where", ["message", "argument", "extra field", "traceback", "stack"])
def test_the_log_check_fails_when_a_secret_is_logged(where: str) -> None:
    with pytest.raises(AssertionError, match="reached the log"):
        assert_kept_out([leaked_record(where, "ttsn_a-leaked-token")], "ttsn_a-leaked-token")


def test_the_log_check_catches_a_number_inside_arbitrary_metadata_without_printing_it() -> None:
    record = logging.makeLogRecord({"msg": "request failed", "diagnostics": {"notes": ["prefix4321suffix"]}})
    with pytest.raises(AssertionError, match=r"^Private speech data reached the log$"):
        assert_kept_out([record], "4321")


def test_the_log_check_catches_a_token_the_server_logs(
    client: TestClient, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    caplog.set_level(logging.INFO)

    def careless_bearer(header: str | None) -> str | None:
        logging.getLogger("ltts.speech_api").info("checking a token", extra={"authorization": header})
        return bearer(header)

    monkeypatch.setattr(speech_router, "bearer", careless_bearer)
    token = switch_on(client)
    response = speak(program(client), token, input="Hello.")
    assert response.status_code == 200
    with pytest.raises(AssertionError, match=r"^Private speech data reached the log$"):
        assert_kept_out(caplog.records, token)


def test_the_log_check_ignores_a_records_clock_and_thread_numbers() -> None:
    # The flaky failure this replaced: '4321' inside relativeCreated=51137.11643218994.
    record = logging.makeLogRecord({"name": "asyncio", "msg": "Using proactor: %s", "args": ("IocpProactor",)})
    record.relativeCreated, record.msecs, record.thread, record.process = 51137.11643218994, 432.1, 4321, 14321
    assert_kept_out([record], "4321")
