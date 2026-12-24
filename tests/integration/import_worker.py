# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Run imports against a real database in a process of their own.

The process uses the application's own engine, so SQLite locking and pool
settings are the shipped ones, and it can be killed in the middle of an import.
It reads a JSON specification and prints one JSON result per step.
"""

import json
import os
import re
import sqlite3
import sys
import threading
import time
from contextlib import closing
from pathlib import Path

from sqlalchemy import create_engine, event, select, text

from src.db.base import Base
from src.db.config import db_settings
from src.db.models import Prompt, PromptShare, User
from src.db.session import engine, get_db_session
from src.services.backup_lock import backup_lock
from src.services.backup_service_db import BackupService
from src.services.logging_service import logging_service
from src.services.prompt_data_service_db import PromptDataService
from src.services.prompt_import_export_service import PromptImportExportService
from src.web.models.enums import ImportMode

IMPORTER = "importer-id"
OTHER = "other-id"
KILLED = 9
_WRITE = re.compile(
    r"^(INSERT INTO|UPDATE|DELETE FROM) (prompts|prompt_\w+|categories|tags)\b"
)


def _reset_schema() -> None:
    if db_settings.is_postgresql:
        if "test" not in (engine.url.database or ""):
            raise RuntimeError("Refusing to reset a database not named for tests")
        with engine.begin() as connection:
            connection.execute(text("DROP SCHEMA public CASCADE"))
            connection.execute(text("CREATE SCHEMA public"))
    else:
        Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)


def _seed(data: PromptDataService, seed: list[dict]) -> None:
    with get_db_session() as session:
        for user_id in (IMPORTER, OTHER):
            session.add(
                User(
                    id=user_id,
                    username=user_id,
                    display_name=user_id,
                    email=f"{user_id}@example.invalid",
                    password_hash="unused",
                    role="editor",
                )
            )
    for item in seed:
        prompt_id = data.add_new_prompt(
            {"title": item["title"], "prompt": item.get("prompt", "old body")},
            item.get("owner", IMPORTER),
        )
        with get_db_session() as session:
            prompt = session.get(Prompt, prompt_id)
            prompt.legacy_public = item.get("legacy_public", False)
            prompt.item_type = item.get("item_type", "prompt")
            if item.get("shared"):
                session.add(
                    PromptShare(
                        prompt_id=prompt_id, grantee_user_id=IMPORTER, permission="read"
                    )
                )
        if item.get("trashed"):
            assert data.delete_prompt(prompt_id)


def _state() -> list[list]:
    with get_db_session() as session:
        rows = []
        for prompt in session.scalars(select(Prompt).order_by(Prompt.id)):
            main = [b.current_version_id for b in prompt.branches]
            latest = max(prompt.versions, key=lambda v: v.version_number)
            rows.append(
                [
                    prompt.title,
                    "trashed" if prompt.trashed_at else "active",
                    prompt.user_id,
                    prompt.category.name if prompt.category else None,
                    sorted(tag.name for tag in prompt.tags),
                    len(prompt.versions),
                    main == [latest.version_id],
                ]
            )
        return rows


def _reference_merge(prompts, data, user_id, visible_to) -> int:
    """The merge algorithm before #362: reload the library for every row."""
    added = 0
    for item in prompts:
        if any(
            prompt["data"]["title"] == item.get("title")
            for prompt in data.load_prompts(visible_to).values()
        ):
            continue
        data.add_new_prompt(item, user_id)
        added += 1
    return added


def _library_page() -> list[str]:
    """The first library page, read the way another request would read it."""
    arguments = {"timeout": 0.2} if db_settings.is_sqlite else {}
    reader = create_engine(db_settings.sqlalchemy_url, connect_args=arguments)
    try:
        with reader.connect() as connection:
            if db_settings.is_postgresql:
                connection.execute(text("SET lock_timeout = '200ms'"))
            return sorted(
                connection.scalars(
                    select(Prompt.title).where(Prompt.trashed_at.is_(None))
                )
            )
    finally:
        reader.dispose()


def _backup_titles(path: Path) -> list[str]:
    with closing(sqlite3.connect(path)) as connection:
        return sorted(row[0] for row in connection.execute("SELECT title FROM prompts"))


def _hold_backup_lock(held: threading.Event, result: dict) -> None:
    """Act as a running backup, and try to write while the import waits for it."""
    with backup_lock:
        held.set()
        time.sleep(1)
        result["writes_before_release"] = result.get("writes", 0)
        with closing(sqlite3.connect(engine.url.database, timeout=0.2)) as other:
            other.execute("BEGIN IMMEDIATE")
            other.rollback()
        result["writable_while_waiting"] = True


def _import(step: dict, data: PromptDataService, backup: BackupService) -> dict:
    result: dict = {}
    fault = step.get("fault", {})
    staged = 0
    queries = 0
    stage = PromptDataService.stage_new_prompt

    def staging(session, item, user_id=None):
        nonlocal staged
        outcome = stage(data, session, item, user_id)
        staged += 1
        if staged == fault.get("at"):
            if fault["kind"] == "kill":
                os._exit(KILLED)
            if fault["kind"] == "read":
                result["read"] = _library_page()
            else:
                raise RuntimeError("injected fault")
        return outcome

    data.stage_new_prompt = staging
    backups_dir = Path(backup.backups_dir)
    existing = set(backups_dir.glob("*.db"))
    make_backup = BackupService.create_backup
    if fault.get("kind") == "backup":
        backup.create_backup = lambda *_: None
    elif not db_settings.is_sqlite:
        # The PostgreSQL backup needs pg_dump; these tests are about the rows.
        backup.create_backup = lambda *_: "stub-backup"
    else:
        backup.create_backup = lambda *args: make_backup(backup, *args)

    def watch(conn, cursor, statement, *_):
        nonlocal queries
        queries += 1
        if _WRITE.match(statement):
            result.setdefault("writes", 0)
            result["writes"] += 1
            if "backup_at_first_write" not in result:
                new = set(backups_dir.glob("*.db")) - existing
                result["backup_at_first_write"] = [_backup_titles(p) for p in new]

    event.listen(engine, "before_cursor_execute", watch)
    holder = None
    if fault.get("kind") == "backup_busy":
        held = threading.Event()
        holder = threading.Thread(target=_hold_backup_lock, args=(held, result))
        holder.start()
        held.wait()
    try:
        arguments = (step["rows"], data, IMPORTER, step.get("visible_to"))
        if step["mode"] == "reference_merge":
            result["added"] = _reference_merge(*arguments)
        else:
            result["added"] = PromptImportExportService().ingest_prompts(
                step["rows"],
                ImportMode(step["mode"]),
                data,
                backup,
                user_id=IMPORTER,
                visible_to_user_id=step.get("visible_to"),
            )
    except Exception as exc:
        result["error"] = type(exc).__name__
        result["cause"] = str(exc.__cause__ or exc)[:600]
    finally:
        event.remove(engine, "before_cursor_execute", watch)
        if holder:
            holder.join()
    result["queries"] = queries
    if db_settings.is_sqlite:
        with engine.connect() as connection:
            result["cache_spill"] = connection.exec_driver_sql(
                "PRAGMA cache_spill"
            ).scalar()
    return result


def main() -> None:
    specification = json.loads(sys.stdin.read())
    audits: list[str] = []
    logging_service.log_audit_event = lambda **event_: audits.append(event_["action"])
    if "seed" in specification:
        _reset_schema()
    data = PromptDataService()
    backup = BackupService(os.environ["PROMPTVAULT_DATA_DIR"])
    if "seed" in specification:
        _seed(data, specification["seed"])
    results = []
    for step in specification["steps"]:
        audits.clear()
        result = _import(step, data, backup)
        result["created_audits"] = audits.count("prompt.create")
        result["state"] = _state()
        results.append(result)
    print("RESULT " + json.dumps(results))


if __name__ == "__main__":
    main()
