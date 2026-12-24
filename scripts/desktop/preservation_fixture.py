# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Populate and exercise actual installed versions using synthetic fixtures and loopback HTTP.

Scope: Published features, candidate-only edits and media, archive restore, functional readback.
Does NOT belong: Launching installers or turning functional observations into release attestations.
"""

import argparse
import io
import json
import math
import os
import struct
import subprocess
import time
import wave
from pathlib import Path
from urllib.request import ProxyHandler, Request, build_opener

from preservation_inventory import digest, read_json, require

VOICE = "kokoro:af_heart"
EXPORT_PATH = "/exports/"
DOCUMENT_PATH = "/documents/"
CHARACTERS = "/characters"
PREFERENCES = "/preferences"
EDIT = "The silver heron returned beside a blue lantern."
NOTE = "Check the lantern colour in revision two."


def recording(hz=180):
    """A generated WAV with syllable-length gaps and enough active audio for Voice Studio."""
    rate = 24000
    data = bytearray()
    for n in range(rate * 12):
        t = n / rate
        value = (math.sin(2 * math.pi * hz * t) + 0.5 * math.sin(4 * math.pi * hz * t)) * 0.2
        data.extend(struct.pack("<h", int(value * 32767) if math.sin(6 * math.pi * t) > -0.6 else 0))
    out = io.BytesIO()
    with wave.open(out, "wb") as wav:
        wav.setparams((1, 2, rate, 0, "NONE", ""))
        wav.writeframes(data)
    return out.getvalue()


class LocalApp:
    def __init__(self, port):
        require(
            8770 <= port <= 8789,
            "Use the installed desktop app's reported loopback port",
        )
        self.prefix = f"http://127.0.0.1:{port}/api"
        self.http = build_opener(ProxyHandler({}))

    def __call__(self, path, method="GET", body=None, binary=False):
        headers = {"x-ltts-client": "installed-preservation-trial"}
        if isinstance(body, dict):
            headers["Content-Type"] = "application/json"
            body = json.dumps(body).encode()
        elif body is not None:
            headers["Content-Type"] = "application/octet-stream"
        req = Request(self.prefix + path, data=body, headers=headers, method=method)
        with self.http.open(req, timeout=180) as response:
            value = response.read()
        if binary:
            return value
        return json.loads(value) if value else None


def wait_export(api, job, pause=False):
    deadline = time.monotonic() + 600
    requested = False
    while time.monotonic() < deadline:
        item = api(EXPORT_PATH + job)
        status = item["job"]["status"]
        if pause and status == "paused" and item["savedSentences"] > 0:
            return
        if not pause and status == "succeeded":
            return
        require(status in {"queued", "running"}, f"Unexpected export status {status}")
        if pause and not requested and item["savedSentences"] > 0:
            api(EXPORT_PATH + job + "/pause", "POST")
            requested = True
        time.sleep(0.15)
    raise TimeoutError("Export did not reach the requested state")


def seed(api, samples, schema):
    require(
        not api("/documents") and not api("/jobs") and not api("/voice-profiles"),
        "Start in a fresh disposable profile",
    )
    docs = []
    for name in ("sample.pdf", "sample.docx", "sample.epub"):
        docs.append(
            api(
                "/documents/upload?filename=" + name,
                "POST",
                (samples / name).read_bytes(),
            )["id"]
        )
    book = "\n\n".join(f'Chapter note {i}. "The river is rising," said Mara.' for i in range(1, 121))
    long_id = api("/documents/text", "POST", {"title": "Heron field notes", "text": book})["id"]
    docs.append(long_id)
    prefix = DOCUMENT_PATH + long_id
    api(prefix + "/progress", "PUT", {"segmentIndex": 2, "voiceId": VOICE})
    api(
        prefix + "/bookmarks",
        "POST",
        {"segmentIndex": 1, "note": "Synthetic flood marker."},
    )
    api(prefix + "/styles", "PUT", {"indexes": [2], "voiceId": VOICE})
    api(prefix + CHARACTERS, "PUT", {"name": "Mara", "voiceId": VOICE})
    api(prefix + "/cast", "PUT", {"dialogueVoiceId": VOICE, "splitDialogue": True})
    if schema >= 19:
        api(
            prefix + "/characters/aliases",
            "PUT",
            {"name": "Mara", "aliases": ["Captain"]},
        )
        api("/preferences/dialogue", "PUT", {"tags": ["calls softly"]})
    if schema >= 17:
        api(
            prefix + "/sound-effects",
            "POST",
            {"segmentIndex": 1, "soundId": "door-creak", "position": 0, "offsetMs": 0},
        )
    api(prefix + "/cast-presets", "POST", {"name": "River readers"})
    folder = api("/library/folders", "POST", {"name": "Field library"})
    collection = api("/library/collections", "POST", {"name": "River notebooks"})
    api(
        prefix + "/shelf",
        "PUT",
        {
            "folderId": folder["id"],
            "favorite": True,
            "documentType": "report",
            "tags": ["river"],
            "genres": ["history"],
        },
    )
    api(
        "/library/collections/" + collection["id"] + "/documents",
        "POST",
        {"add": [long_id, docs[0]]},
    )
    api("/pronunciations", "POST", {"word": "Kael", "sayAs": "Kale"})
    api(
        PREFERENCES,
        "PUT",
        {**api(PREFERENCES), "playbackRate": 1.25, "exportFormat": "wav"},
    )
    api(
        "/integrations/audiobookshelf",
        "PUT",
        {"url": "http://127.0.0.1:8077", "libraryId": "fixture"},
    )
    voice = api(
        "/voice-profiles?name=River%20reference&consent=true&source=import",
        "POST",
        recording(),
    )
    finished = api("/exports", "POST", {"documentId": docs[1], "voiceId": VOICE, "format": "wav"})["id"]
    wait_export(api, finished)
    paused = api("/exports", "POST", {"documentId": long_id, "voiceId": VOICE, "format": "wav"})["id"]
    wait_export(api, paused, pause=True)
    return {
        "documents": docs,
        "voice": voice["id"],
        "complete": finished,
        "paused": paused,
        "hardware": False,
    }


def extend(api):
    doc = api("/documents/upload?filename=lantern.txt", "POST", b"A heron waited by the path.")["id"]
    prefix = DOCUMENT_PATH + doc
    api(
        prefix + "/edits",
        "POST",
        {"expectedVersion": 0, "sectionIndex": 0, "paragraphIndex": 0, "text": EDIT},
    )
    # Download once before capturing the baseline because the app records every download in Exports.
    original = api(prefix + "/document-export?format=source", binary=True)
    require(original == b"A heron waited by the path.", "Changed source after editing")
    api(
        prefix + "/comments",
        "POST",
        {
            "body": NOTE,
            "sectionIndex": 0,
            "paragraphIndex": 0,
            "quote": "silver heron",
            "quoteOffset": 4,
        },
    )
    api(prefix + CHARACTERS, "PUT", {"name": "Mara", "voiceId": VOICE})
    api(prefix + "/characters/aliases", "PUT", {"name": "Mara", "aliases": ["Captain"]})
    api(
        prefix + "/sound-effects",
        "POST",
        {"segmentIndex": 0, "soundId": "door-creak", "position": 0, "offsetMs": 0},
    )
    for kind, hz, section in (("music", 220, None), ("effect", 330, 0)):
        item = api(f"/media?name=Heron-{kind}&kind={kind}", "POST", recording(hz))
        api(
            prefix + "/media",
            "PUT",
            {"kind": kind, "sectionIndex": section, "mediaId": item["id"]},
        )
    engine = next(e for e in api("/engines") if e["id"] == "chatterbox")
    hardware = (engine.get("performance") or {}).get("preference") is not None
    if hardware:
        api("/engines/chatterbox/performance", "PUT", {"preference": "cpu"})
    return {"modernDocument": doc, "hardware": hardware}


def exercise(api, fixture, restored=False):
    """Read all sections and fetch actual playable bytes from this running installation."""
    import hashlib

    payload = {}
    for doc in fixture["documents"]:
        prefix = DOCUMENT_PATH + doc
        detail = api(prefix)
        payload[doc] = [api(prefix + f"/sections/{s['index']}") for s in detail["sections"]]
        require(any(s["segments"] for s in payload[doc]), "Unreadable document")
    prefix = DOCUMENT_PATH + fixture["documents"][-1]
    require(
        api(prefix + "/bookmarks") and api(prefix + CHARACTERS),
        "Missing bookmark or cast",
    )
    require(
        api("/cast-presets") and api("/pronunciations"),
        "Missing cast preset or pronunciation",
    )
    require(math.isclose(api(PREFERENCES)["playbackRate"], 1.25, rel_tol=0.0, abs_tol=1e-12), "Reading preference lost")
    settings = api("/integrations/audiobookshelf")
    require(
        settings["url"] == (None if restored else "http://127.0.0.1:8077"),
        "Unexpected integration settings",
    )
    if fixture["hardware"] and not restored:
        engine = next(e for e in api("/engines") if e["id"] == "chatterbox")
        require(
            engine["performance"]["preference"] == "cpu",
            "Optional engine preference lost",
        )
    for name, url in (
        ("recording", "/voice-profiles/" + fixture["voice"] + "/reference"),
        ("export", EXPORT_PATH + fixture["complete"] + "/download"),
    ):
        data = api(url, binary=True)
        with wave.open(io.BytesIO(data), "rb") as wav:
            require(wav.getnframes() > 0, "Unreadable WAV")
        payload[name] = hashlib.sha256(data).hexdigest()
    paused = api(EXPORT_PATH + fixture["paused"])
    require(
        paused["job"]["status"] == "paused" and paused["savedSentences"] > 0,
        "No resumable export",
    )
    if doc := fixture.get("modernDocument"):
        prefix = DOCUMENT_PATH + doc
        require(api(prefix + "/editor")["history"][0]["after"] == EDIT, "Missing revision")
        [comment] = api(prefix + "/comments")
        require(
            comment["body"] == NOTE and not comment["detached"],
            "Comment no longer anchored",
        )
        assigned = api(prefix + "/media")
        require(
            {a["media"]["kind"] for a in assigned} == {"effect", "music"},
            "Missing media assignment",
        )
        for item in assigned:
            media = item["media"]
            data = api(prefix + "/media/" + media["id"] + "/audio", binary=True)
            payload[media["id"]] = hashlib.sha256(data).hexdigest()
    return {
        "functionalContentSha256": digest(payload),
        "recording": payload["recording"],
        "export": payload["export"],
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("action", choices=("seed", "extend", "exercise", "restore", "exercise-restored"))
    cli.add_argument("--port", type=int, required=True)
    cli.add_argument("--fixture", type=Path)
    cli.add_argument("--modern", type=Path)
    cli.add_argument("--output", type=Path, required=True)
    cli.add_argument("--samples", type=Path)
    cli.add_argument("--source-schema", type=int, choices=(16, 17, 20, 25, 28))
    args = cli.parse_args()
    require(os.name == "nt", "Run inside the dedicated Windows test guest")
    system = subprocess.check_output(
        [
            "powershell.exe",
            "-NoProfile",
            "-Command",
            "(Get-CimInstance Win32_ComputerSystem).Model",
        ],
        text=True,
        timeout=30,
    ).strip()
    require("VirtualBox" in system, "Refusing to operate outside the dedicated test guest")
    require(not args.output.exists(), "Use a new result filename")
    api = LocalApp(args.port)
    if args.action == "seed":
        require(
            args.source_schema and args.samples,
            "Supply published schema and synthetic sample files",
        )
        result = seed(api, args.samples, args.source_schema)
    else:
        require(args.fixture, "Supply the original fixture ID file")
        fixture = read_json(args.fixture)
        if args.modern:
            fixture.update(read_json(args.modern))
        if args.action == "extend":
            exercise(api, fixture)
            result = extend(api)
        elif args.action == "restore":
            archive = api("/recovery/archives", "POST", {"scope": "complete"})
            path = "/recovery/archives/" + archive["id"]
            require(
                api(path + "/verify", "POST")["compatible"],
                "Archive verification failed",
            )
            result = {"archive": archive["id"], **api(path + "/restore-copy", "POST")}
        else:
            result = exercise(api, fixture, restored=args.action == "exercise-restored")
    with args.output.open("x", encoding="utf-8") as out:
        json.dump(result, out, sort_keys=True, indent=2)


if __name__ == "__main__":
    main()
