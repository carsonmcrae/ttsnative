# SPDX-License-Identifier: MIT
# Copyright (c) 2026 Carson McRae
"""Purpose: Inventory an installed synthetic Windows library without opening it for writing.

Scope: Hash original columns and every fixture-owned file, check integrity and segment links,
and compare the complete before/after/restored inventories. Keep individual row contents private.
Does NOT belong: Running an installer, seeding a library, or attesting that anyone used the app.
"""

import argparse
import hashlib
import json
import sqlite3
from contextlib import closing
from pathlib import Path

GROUPS = {
    "document-text": ("documents", "segments", "document_details"),
    "bookmarks-progress": ("bookmarks", "progress"),
    "annotations-casts": (
        "segment_annotations",
        "document_characters",
        "document_cast",
        "cast_presets",
        "character_aliases",
        "sound_effects",
    ),
    "pronunciations": ("pronunciations",),
    "shelf": (
        "folders",
        "collections",
        "collection_documents",
        "document_shelf",
        "document_tags",
        "document_genres",
    ),
    "voice-profiles-recordings": (
        "voice_profiles",
        "voice_sessions",
        "voice_takes",
        "voice_blends",
    ),
    "export-output": ("jobs",),
    "export-workspace": ("jobs",),
    "preferences-integrations": ("preferences",),
}
FEATURES = {
    "edit-history-comments": (
        "document_sources",
        "paragraph_edits",
        "paragraph_origins",
        "document_comments",
    ),
    "imported-media": ("imported_media", "media_assignments"),
}
# These tables can legitimately be empty for this particular fixture.
OPTIONAL = {
    "voice_sessions",
    "voice_takes",
    "voice_blends",
    "document_details",
    "paragraph_origins",
}
VERSIONED = {"character_aliases": 19, "sound_effects": 17}
VOLATILE = {"documents": {"last_opened_at"}}


def digest(value):
    """The same content has one digest regardless of dictionary insertion order."""
    data = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
    return hashlib.sha256(data).hexdigest()


def file_hash(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def assets(root, subtree):
    result = {}
    directory = root / subtree
    for path in sorted(directory.rglob("*")):
        require(
            not path.is_symlink() and not path.is_junction(),
            f"Unexpected filesystem link in {subtree}",
        )
        if path.is_file():
            result[path.relative_to(root).as_posix()] = file_hash(path)
    return result


def read_rows(conn, table, columns, group):
    # Identifiers originate exclusively from our table allowlist and the corresponding live schema.
    available = {row[1] for row in conn.execute(f'PRAGMA table_info("{table}")')}
    require(set(columns) <= available, f"Missing column in {table}")
    fields = ", ".join('"' + field.replace('"', '""') + '"' for field in columns)
    where = ""
    if table == "jobs":
        state = "succeeded" if group == "export-output" else "paused"
        where = f" WHERE kind='export' AND status='{state}'"
    if table == "preferences":
        where = " WHERE key NOT GLOB 'audio-cache-lease/*' AND key NOT GLOB 'audio-cache-retired/*'"
    records = []
    for row in conn.execute(f'SELECT {fields} FROM "{table}"{where}'):
        records.append(digest([hashlib.sha256(v).hexdigest() if isinstance(v, bytes) else v for v in row]))
    require(
        records or table in OPTIONAL,
        f"Missing required fixture data in {table} ({group})",
    )
    return sorted(records)


def inventory(root, baseline=None, modern=False):
    root = root.resolve(strict=True)
    database = root / "ltts.sqlite3"
    require(database.is_file(), "Active SQLite database missing")
    uri = database.as_uri() + "?mode=ro"
    groups = GROUPS | FEATURES if modern else GROUPS
    result = {"schema": None, "columns": {}, "groups": {}}
    with closing(sqlite3.connect(uri, uri=True)) as conn:
        conn.execute("BEGIN")
        require(
            conn.execute("PRAGMA integrity_check").fetchall() == [("ok",)],
            "SQLite integrity failed",
        )
        require(
            not conn.execute("PRAGMA foreign_key_check").fetchall(),
            "Broken foreign key",
        )
        schema = conn.execute("PRAGMA user_version").fetchone()[0]
        result["schema"] = schema
        source = baseline["schema"] if baseline else schema
        require(schema >= source >= 16, "Unexpected source or destination schema")
        for group, tables in groups.items():
            entries = {}
            for table in tables:
                if VERSIONED.get(table, 0) > source:
                    continue
                schema_columns = [r[1] for r in conn.execute(f'PRAGMA table_info("{table}")')]
                require(schema_columns, f"Missing table {table}")
                columns = (
                    baseline["columns"][table]
                    if baseline
                    else [key for key in schema_columns if key not in VOLATILE.get(table, ())]
                )
                result["columns"][table] = columns
                entries[table] = read_rows(conn, table, columns, group)
            result["groups"][group] = entries
        docs = {row[0] for row in conn.execute("SELECT id FROM documents")}
        require(len(docs) >= 4, "Missing imported fixture documents")
        for table in ("progress", "bookmarks", "segment_annotations", "sound_effects"):
            if table not in result["columns"]:
                continue
            missing = conn.execute(
                f'SELECT 1 FROM "{table}" t LEFT JOIN segments s '
                "ON t.document_id=s.document_id AND t.segment_idx=s.idx WHERE s.idx IS NULL"
            ).fetchone()
            require(not missing, f"Unresolved segment reference in {table}")
        for job, status, payload, data in conn.execute(
            "SELECT id,status,payload_json,result_json FROM jobs WHERE kind='export'"
        ):
            require(
                json.loads(payload)["documentId"] in docs,
                f"Missing document for export {job}",
            )
            if status == "succeeded":
                name = json.loads(data)["filename"]
                require(Path(name).name == name, "Unsafe export filename")
                require(
                    (root / "exports" / job / name).is_file(),
                    f"Missing output for {job}",
                )
            if status == "paused":
                require(
                    any((root / "exports" / job / "parts").glob("*.flac")),
                    f"Missing saved sentences for {job}",
                )
        for (profile,) in conn.execute("SELECT id FROM voice_profiles"):
            require(
                (root / "voices" / profile / "reference.wav").is_file(),
                "Missing profile recording",
            )
        # A portable restore deliberately strips local integration settings. Compare these separately.
        result["localIntegration"] = sorted(
            digest(list(row)) for row in conn.execute("SELECT name,config_json FROM integrations")
        )
    files = assets(root, "exports")
    result["groups"]["export-output"]["files"] = {k: v for k, v in files.items() if "/parts/" not in k}
    result["groups"]["export-workspace"]["files"] = {k: v for k, v in files.items() if "/parts/" in k}
    result["groups"]["voice-profiles-recordings"]["files"] = assets(root, "voices")
    result["groups"]["shelf"]["covers"] = assets(root, "covers")
    if modern:
        result["groups"]["imported-media"]["files"] = assets(root, "media/imports")
        require(result["groups"]["imported-media"]["files"], "Missing imported audio")
    result["hashes"] = {group: digest(entries) for group, entries in result["groups"].items()}
    return result


def compare(before, after, restored):
    for name, value in (("before", before), ("after", after), ("restore", restored)):
        require(
            value["hashes"] == {k: digest(v) for k, v in value["groups"].items()},
            f"Inconsistent {name} hashes",
        )
    require(after["schema"] == restored["schema"] >= before["schema"], "Schema mismatch")
    require(
        before["columns"] == after["columns"] == restored["columns"],
        "Inventory column set changed",
    )
    require(
        set(before["groups"]) == set(after["groups"]) == set(restored["groups"]),
        "Inventory categories changed",
    )
    for group, original in before["groups"].items():
        require(original == after["groups"][group], f"Changed after upgrade: {group}")
        require(original == restored["groups"][group], f"Changed after restore: {group}")
    require(
        before["localIntegration"] and before["localIntegration"] == after["localIntegration"],
        "Local integration settings changed during installation",
    )
    require(
        not restored["localIntegration"],
        "Portable restore contains local integration settings",
    )


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="action", required=True)
    capture = sub.add_parser("capture")
    capture.add_argument("data", type=Path)
    capture.add_argument("output", type=Path)
    capture.add_argument("--baseline", type=Path)
    capture.add_argument("--modern", action="store_true")
    checks = sub.add_parser("compare")
    checks.add_argument("inventories", type=Path, nargs=3)
    args = cli.parse_args()
    if args.action == "compare":
        compare(*(read_json(path) for path in args.inventories))
        print("Original, upgraded and restored fixture rows, files and relationships match.")
    else:
        report = inventory(args.data, read_json(args.baseline) if args.baseline else None, args.modern)
        with args.output.open("x", encoding="utf-8") as output:
            json.dump(report, output, sort_keys=True, indent=2)
