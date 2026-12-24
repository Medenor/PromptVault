# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Backups run off the event loop without overlapping other backup operations.

Every database access, of the application and of the backup subsystem, hits one
real database, and requests go through the ASGI application on a single event
loop, as in production. A dump is held with an event, not slowed with sleeps.

The PostgreSQL leg needs `pg_dump` and `psql` and a `DATABASE_URL` naming a
disposable test database.
"""

import asyncio
import logging
import os
import threading
from contextlib import contextmanager
from datetime import UTC, datetime
from importlib import import_module
from pathlib import Path
from types import SimpleNamespace

import httpx
import psycopg
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from src.db.base import Base
from src.db.models import Backup, Prompt
from src.db.models.backup_audit_log import AuditLogEntry
from src.db.models.backup_storage_provider import BackupStorageProvider
from src.db.models.user import User
from src.services import backup_creation_service
from src.services.backup_cloud_service import BackupCloudService
from src.services.backup_dump_strategy import (
    PostgresDumpStrategy,
    SqliteDumpStrategy,
)
from src.services.backup_encryption_service import BackupEncryptionService
from src.services.backup_lock import backup_lock, run_when_idle
from src.services.logging_service import logging_service
from tests.conftest import PG_AVAILABLE, PG_DATABASE_URL, requires_postgres

PASSPHRASE = "correct horse battery"
PASSWORD = "Concurrency-Admin-Passw0rd"
WATCHDOG_SECONDS = 8
TIMEOUT = 20


@pytest.fixture(
    params=["sqlite", pytest.param("postgresql", marks=requires_postgres)],
)
def app_env(request, temp_data_dir, monkeypatch):
    """The application, its admin and its backups on one real database."""
    from src.config import auth_config
    from src.db import config as config_module
    from src.db import session as session_module
    from src.services.auth.password_service import PasswordService
    from src.web import app as web_app

    if request.param == "postgresql":
        assert PG_AVAILABLE
        assert "test" in (make_url(PG_DATABASE_URL).database or "")
        url = PG_DATABASE_URL
    else:
        url = f"sqlite:///{os.path.join(temp_data_dir, 'app.db')}"
    monkeypatch.setattr(config_module.db_settings, "DATABASE_URL", url)
    engine = create_engine(config_module.db_settings.sqlalchemy_url)
    if request.param == "sqlite":

        @event.listens_for(engine, "connect")
        def _foreign_keys(dbapi_conn, _record):
            dbapi_conn.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False)

    @contextmanager
    def session_scope():
        session = factory()
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise
        finally:
            session.close()

    monkeypatch.setattr(session_module, "engine", engine)
    monkeypatch.setattr(session_module, "SessionLocal", factory)
    for module in (
        "src.db.session",
        "src.services.backup_audit_service",
        "src.services.backup_cloud_service",
        "src.services.backup_metadata_store",
        "src.services.backup_restore_service",
        "src.services.backup_service_db",
    ):
        monkeypatch.setattr(f"{module}.get_db_session", session_scope)
    settings = auth_config.AuthConfig()
    assert settings.auth_enabled
    monkeypatch.setattr(auth_config, "auth_settings", settings)

    original = (
        web_app.data_service,
        web_app.backup_service,
        web_app.import_export_service,
    )
    web_app.configure_services(data_dir=temp_data_dir)

    now = datetime.now(UTC)
    with session_scope() as session:
        session.add(
            User(
                id="concurrency-admin",
                username="concurrencyadmin",
                email="concurrency@example.com",
                password_hash=PasswordService(settings).hash_password(PASSWORD),
                role="admin",
                is_active=True,
                email_verified=True,
                created_at=now,
                updated_at=now,
            )
        )
        session.add(Prompt(title="Alpha", prompt="Alpha body"))
        session.add(Prompt(title="Beta", prompt="Beta body"))

    try:
        yield {
            "app": web_app.app,
            "service": web_app.backup_service,
            "session": session_scope,
            "headers": {},
            "url": config_module.db_settings.libpq_url,
            "backups_dir": Path(web_app.backup_service.backups_dir),
            "strategy": (
                SqliteDumpStrategy
                if request.param == "sqlite"
                else PostgresDumpStrategy
            ),
        }
    finally:
        web_app.data_service, web_app.backup_service = original[:2]
        web_app.import_export_service = original[2]
        from src.web.routers import backup as backup_router_module

        backup_router_module._backup_service = original[1]
        if request.param == "postgresql":
            Base.metadata.drop_all(engine)
        engine.dispose()


class Gate:
    """Holds a dump or restore inside its worker until released."""

    def __init__(self, monkeypatch, owner, method: str):
        self.entered = threading.Event()
        self.second = threading.Event()
        self.release = threading.Event()
        self.active = 0
        self.max_active = 0
        self.calls = 0
        self._guard = threading.Lock()
        original = getattr(owner, method)

        def held(*args, **kwargs):
            with self._guard:
                self.calls += 1
                self.active += 1
                self.max_active = max(self.max_active, self.active)
                (self.entered if self.calls == 1 else self.second).set()
            try:
                assert self.release.wait(TIMEOUT), "the gate was never released"
                return original(*args, **kwargs)
            finally:
                with self._guard:
                    self.active -= 1

        monkeypatch.setattr(owner, method, held)


def drive(env, scenario):
    """Run ``scenario(client)`` against the application on one event loop."""

    async def main():
        transport = httpx.ASGITransport(app=env["app"])
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver", headers=env["headers"]
        ) as client:
            await log_in(client)
            return await asyncio.wait_for(scenario(client), TIMEOUT)

    return asyncio.run(main())


async def log_in(client) -> None:
    """Sign the administrator in with a password, as the login page does."""
    response = await client.post(
        "/api/auth/login",
        json={"username_or_email": "concurrencyadmin", "password": PASSWORD},
    )
    assert response.status_code == 200, response.text
    client.headers["Authorization"] = f"Bearer {response.json()['access_token']}"


async def entered(gate_event: threading.Event) -> None:
    assert await asyncio.to_thread(gate_event.wait, TIMEOUT)


async def create(client, **data):
    return await client.post("/api/backups", data={"name": "manual", **data})


def titles(env) -> set[str]:
    with env["session"]() as session:
        return {title for (title,) in session.query(Prompt.title)}


def add_prompt(env, title: str) -> None:
    with env["session"]() as session:
        session.add(Prompt(title=title, prompt=f"{title} body"))


def rows(env) -> list[str]:
    with env["session"]() as session:
        return [row_id for (row_id,) in session.query(Backup.id)]


def audit(env, operation: str) -> list[tuple[str, str | None]]:
    with env["session"]() as session:
        return [
            (row.outcome, row.performed_by)
            for row in session.query(AuditLogEntry).filter_by(operation=operation)
        ]


def leftovers(env) -> list[str]:
    return sorted(path.name for path in env["backups_dir"].iterdir())


class TestResponsiveness:
    def test_library_is_served_while_a_backup_is_being_dumped(
        self, app_env, monkeypatch
    ):
        gate = Gate(monkeypatch, app_env["strategy"], "dump")

        async def scenario(client):
            backup = asyncio.create_task(create(client))
            await entered(gate.entered)
            library = await client.get("/api/prompts")
            still_running = not backup.done()
            gate.release.set()
            return library, still_running, await backup

        library, still_running, backup = drive(app_env, scenario)

        assert still_running
        assert library.status_code == 200
        assert "Alpha" in library.text
        assert backup.status_code == 200, backup.text

    def test_cancelled_request_still_leaves_a_complete_backup(
        self, app_env, monkeypatch
    ):
        gate = Gate(monkeypatch, app_env["strategy"], "dump")

        async def scenario(client):
            backup = asyncio.create_task(create(client))
            await entered(gate.entered)
            backup.cancel()
            gate.release.set()
            await asyncio.gather(backup, return_exceptions=True)
            # The worker thread is not cancelled; wait for it to finish.
            await run_when_idle(lambda: None)

        drive(app_env, scenario)

        [backup_id] = rows(app_env)
        assert len(leftovers(app_env)) == 2
        assert app_env["service"].get_backup_info(backup_id)["size_bytes"] > 0
        assert audit(app_env, "backup.create") == [("success", "concurrencyadmin")]


class TestExclusion:
    def test_overlapping_backups_run_one_at_a_time_and_stay_distinct(
        self, app_env, monkeypatch
    ):
        gate = Gate(monkeypatch, app_env["strategy"], "dump")

        async def scenario(client):
            first = asyncio.create_task(create(client))
            await entered(gate.entered)
            second = asyncio.create_task(create(client))
            overlapped = await asyncio.to_thread(gate.second.wait, 0.5)
            gate.release.set()
            responses = await asyncio.gather(first, second)
            checks = [
                await client.post(f"/api/backups/{r.json()['backup_id']}/verify")
                for r in responses
            ]
            return overlapped, responses, checks

        overlapped, responses, checks = drive(app_env, scenario)

        assert not overlapped
        assert gate.max_active == 1
        ids = {response.json()["backup_id"] for response in responses}
        assert len(ids) == 2
        assert set(rows(app_env)) == ids
        assert all(check.json()["valid"] for check in checks)
        assert audit(app_env, "backup.create") == [("success", "concurrencyadmin")] * 2

    def test_restore_waits_for_a_running_backup_without_stopping_the_loop(
        self, app_env, monkeypatch
    ):
        source = app_env["service"].create_backup("source")
        add_prompt(app_env, "Gamma")
        gate = Gate(monkeypatch, app_env["strategy"], "dump")

        async def scenario(client):
            backup = asyncio.create_task(create(client))
            await entered(gate.entered)
            restore = asyncio.create_task(
                client.post(f"/api/backups/{source}/restore", json={})
            )
            done, _ = await asyncio.wait([restore], timeout=0.5)
            library = await client.get("/api/prompts")
            during = titles(app_env)
            gate.release.set()
            return done, library, during, await backup, await restore

        done, library, during, backup, restore = drive(app_env, scenario)

        assert not done
        assert library.status_code == 200
        assert "Gamma" in during
        assert backup.status_code == 200, backup.text
        # The restore takes its own safety backup while holding the lock.
        assert restore.status_code == 200, restore.text
        assert titles(app_env) == {"Alpha", "Beta"}
        assert gate.calls == 2
        assert len(rows(app_env)) == 3

    def test_backup_waits_for_a_running_restore(self, app_env, monkeypatch):
        service = app_env["service"]
        source = service.create_backup("source")
        restoring = Gate(monkeypatch, app_env["strategy"], "restore")
        results = {}
        restore = threading.Thread(
            target=lambda: results.update(restored=service.restore_backup(source))
        )
        restore.start()
        assert restoring.entered.wait(TIMEOUT)

        backup = threading.Thread(
            target=lambda: results.update(backup=service.create_backup("waiting"))
        )
        backup.start()
        backup.join(0.5)
        blocked = backup.is_alive()
        restoring.release.set()
        restore.join(TIMEOUT)
        backup.join(TIMEOUT)

        assert blocked
        assert results["restored"] is True
        assert results["backup"] in rows(app_env)

    @pytest.mark.parametrize(
        "request_line",
        [
            ("DELETE", "/api/backups/{id}", {}),
            ("DELETE", "/api/backups?confirm=DELETE_ALL", {}),
            ("POST", "/api/backups/compress", {"days_threshold": "1"}),
            (
                "POST",
                "/api/backups/cleanup",
                {"dry_run": "false", "retention_days": "1"},
            ),
        ],
        ids=["delete", "delete-all", "compress", "cleanup"],
    )
    def test_maintenance_waits_for_a_running_backup(
        self, app_env, monkeypatch, request_line
    ):
        method, path, data = request_line
        old = app_env["service"].create_backup("old")
        gate = Gate(monkeypatch, app_env["strategy"], "dump")

        async def scenario(client):
            backup = asyncio.create_task(create(client))
            await entered(gate.entered)
            maintenance = asyncio.create_task(
                client.request(method, path.format(id=old), data=data)
            )
            done, _ = await asyncio.wait([maintenance], timeout=0.5)
            library = await client.get("/api/prompts")
            gate.release.set()
            return done, library, await backup, await maintenance

        done, library, backup, maintenance = drive(app_env, scenario)

        assert not done
        assert library.status_code == 200
        assert backup.status_code == 200, backup.text
        assert maintenance.status_code == 200, maintenance.text

    def test_scheduled_backup_holds_the_lock_until_its_upload_ends(
        self, app_env, monkeypatch
    ):
        from src.services.backup_scheduler_service import BackupSchedulerService

        def is_free() -> bool:
            found = []

            def probe():
                if backup_lock.acquire(blocking=False):
                    backup_lock.release()
                    found.append(True)

            thread = threading.Thread(target=probe)
            thread.start()
            thread.join(TIMEOUT)
            return bool(found)

        seen = []
        scheduler = BackupSchedulerService(app_env["service"])
        monkeypatch.setattr(
            "src.services.backup_scheduler_service.get_db_session", app_env["session"]
        )
        monkeypatch.setattr(
            scheduler, "_upload_to_cloud", lambda *args: seen.append(is_free())
        )
        monkeypatch.setattr(
            "src.services.backup_scheduler_service.BackupScheduleRepository",
            lambda session: type(
                "Repo",
                (),
                {
                    "get_active": lambda self: type(
                        "Schedule",
                        (),
                        {
                            "encrypt_scheduled_backups": False,
                            "cloud_provider_id": "provider",
                        },
                    )()
                },
            )(),
        )

        scheduler._run_scheduled_backup()

        assert seen == [False]
        assert is_free()


class Watchdog:
    """Unblocks a restore that waits on another request's PostgreSQL locks.

    Such a restore holds the event loop, so no asyncio timeout can end it. After
    `WATCHDOG_SECONDS` the idle transactions are terminated, which lets the
    restore finish and the test fail on `fired`.
    """

    def __init__(self, env):
        self.fired = False
        self.done = threading.Event()
        self.url = env["url"]
        self.thread = threading.Thread(target=self._watch)

    def _watch(self):
        if self.done.wait(WATCHDOG_SECONDS) or not self.url.startswith("postgres"):
            return
        self.fired = True
        with psycopg.connect(self.url, autocommit=True) as connection:
            connection.execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                "WHERE datname = current_database() "
                "AND state = 'idle in transaction'"
            )

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *exc):
        self.done.set()
        self.thread.join(TIMEOUT)


class TestRestoreAgainstWaitingRequests:
    """Full restores handle open transactions from other requests."""

    @pytest.mark.parametrize("request_kind", ["import", "sync"])
    def test_postgres_restore_reports_conflict_while_request_is_open(
        self, app_env, monkeypatch, request_kind
    ):
        if app_env["strategy"] is not PostgresDumpStrategy:
            pytest.skip("requires PostgreSQL table locks")

        from src.services.trash_service import TrashService

        source = app_env["service"].create_backup("source")
        add_prompt(app_env, "Gamma")
        if request_kind == "import":
            router = import_module("src.web.routers.import_export_router")
            gate = Gate(monkeypatch, router, "_process_import")
            method, path = "POST", "/api/import"
            body = {
                "files": {
                    "file": (
                        "prompts.md",
                        b"# Imported\n\n## Prompt\n\nImported body\n",
                        "text/markdown",
                    )
                }
            }
        else:
            gate = Gate(monkeypatch, TrashService, "list_entries")
            method, path = "GET", "/api/trash"
            body = {}

        async def scenario(client):
            in_flight = asyncio.create_task(client.request(method, path, **body))
            try:
                await entered(gate.entered)
                with Watchdog(app_env) as watchdog:
                    response = await client.post(
                        f"/api/backups/{source}/restore", json={}
                    )
                assert not watchdog.fired
                assert response.status_code == 409, response.text
                assert "database is busy" in response.json()["error"]
                assert titles(app_env) == {"Alpha", "Beta", "Gamma"}
                assert audit(app_env, "backup.restore") == [
                    ("failure", "concurrencyadmin")
                ]
            finally:
                gate.release.set()
                completed = await in_flight
            assert completed.status_code == 200, completed.text
            library = await client.get("/api/prompts")
            assert library.status_code == 200, library.text
            assert "Gamma" in library.text
            return await client.post(f"/api/backups/{source}/restore", json={})

        retry = drive(app_env, scenario)
        assert retry.status_code == 200, retry.text
        assert titles(app_env) == {"Alpha", "Beta"}

    def test_restore_starting_before_a_finished_backup_request_resumes(
        self, app_env, monkeypatch
    ):
        from src.web.routers import backup as router_module

        source = app_env["service"].create_backup("source")
        add_prompt(app_env, "Gamma")
        unlocked = threading.Event()
        resume = threading.Event()
        original = router_module._create_and_upload

        def held_after_unlock(*args):
            result = original(*args)
            unlocked.set()
            assert resume.wait(TIMEOUT)
            return result

        monkeypatch.setattr(router_module, "_create_and_upload", held_after_unlock)

        async def scenario(client):
            backup = asyncio.create_task(create(client))
            await entered(unlocked)
            try:
                with Watchdog(app_env) as watchdog:
                    restore = await client.post(
                        f"/api/backups/{source}/restore", json={}
                    )
                assert not watchdog.fired, "the restore waited on the backup request"
            finally:
                resume.set()
            return restore, await backup

        restore, backup = drive(app_env, scenario)

        assert restore.status_code == 200, restore.text
        assert backup.status_code == 200, backup.text
        assert titles(app_env) == {"Alpha", "Beta"}

    @pytest.mark.parametrize(
        "request_line",
        [
            ("DELETE", "/api/backups/{other}", {}),
            ("DELETE", "/api/backups?confirm=DELETE_ALL", {}),
            ("POST", "/api/backups/compress", {"data": {"days_threshold": "1"}}),
            (
                "POST",
                "/api/backups/cleanup",
                {"data": {"dry_run": "false", "retention_days": "1"}},
            ),
            ("POST", "/api/backups/{other}/restore", {"json": {"prompt_ids": [1]}}),
        ],
        ids=["delete", "delete-all", "compress", "cleanup", "selective-restore"],
    )
    def test_restore_overtaking_a_waiting_request(
        self, app_env, monkeypatch, request_line
    ):
        method, path, body = request_line
        service = app_env["service"]
        source = service.create_backup("source")
        other = service.create_backup("other")
        add_prompt(app_env, "Gamma")
        waiting = threading.Event()
        resume = asyncio.Event()

        async def long_poll(_seconds):
            # Keep the queued request waiting until the restore has finished.
            waiting.set()
            await resume.wait()

        monkeypatch.setattr(
            "src.services.backup_lock.asyncio", SimpleNamespace(sleep=long_poll)
        )
        busy, free = threading.Event(), threading.Event()

        def hold_lock():
            with backup_lock:
                busy.set()
                free.wait(TIMEOUT)

        holder = threading.Thread(target=hold_lock)

        async def scenario(client):
            holder.start()
            await entered(busy)
            queued = asyncio.create_task(
                client.request(method, path.format(other=other), **body)
            )
            await entered(waiting)
            free.set()
            holder.join(TIMEOUT)
            try:
                with Watchdog(app_env) as watchdog:
                    restore = await client.post(
                        f"/api/backups/{source}/restore", json={}
                    )
                assert not watchdog.fired, "the restore waited on the queued request"
            finally:
                resume.set()
            return restore, await queued

        restore, queued = drive(app_env, scenario)

        assert restore.status_code == 200, restore.text
        assert queued.status_code == 200, queued.text


class TestEndpointRoundtrip:
    @pytest.mark.parametrize("encrypt", [False, True], ids=["plain", "encrypted"])
    def test_backup_verifies_restores_and_is_audited(
        self, app_env, monkeypatch, encrypt
    ):
        events = []

        class Capture(logging.Handler):
            def emit(self, record):
                events.append(
                    (
                        record.action,
                        logging_service.get_request_id(),
                        logging_service.get_actor(),
                        threading.current_thread() is threading.main_thread(),
                    )
                )

        handler = Capture()
        monkeypatch.setattr(logging_service.get_audit_logger(), "level", logging.INFO)
        logging_service.get_audit_logger().addHandler(handler)
        secret = {"passphrase": PASSPHRASE} if encrypt else {}
        created_audit = []

        async def scenario(client):
            created = await create(client, encrypt=str(encrypt).lower(), **secret)
            backup_id = created.json()["backup_id"]
            verified = await client.post(f"/api/backups/{backup_id}/verify")
            # A restore returns the audit log to the snapshot, so read it now.
            created_audit.extend(audit(app_env, "backup.create"))
            add_prompt(app_env, "Gamma")
            restored = await client.post(
                f"/api/backups/{backup_id}/restore", json=secret
            )
            return created, verified, restored

        try:
            created, verified, restored = drive(app_env, scenario)
        finally:
            logging_service.get_audit_logger().removeHandler(handler)

        assert created.status_code == 200, created.text
        assert verified.json()["valid"] is True
        assert restored.status_code == 200, restored.text
        assert titles(app_env) == {"Alpha", "Beta"}
        # The worker thread logs under the request that started it.
        first = next(e for e in events if e[0] == "backup.create")
        assert first[1:] == (
            created.headers["x-request-id"],
            "concurrencyadmin",
            False,
        )
        assert audit(app_env, "backup.restore") == [("success", "concurrencyadmin")]
        assert created_audit == [("success", "concurrencyadmin")]
        assert not any(
            name.startswith(".") or name.endswith((".tmp", ".decrypted"))
            for name in leftovers(app_env)
        )

    def test_cloud_upload_runs_in_the_worker_and_its_failure_keeps_the_backup(
        self, app_env, monkeypatch
    ):
        with app_env["session"]() as session:
            session.add(
                BackupStorageProvider(
                    id="provider",
                    name="test",
                    provider_type="s3",
                    bucket_name="bucket",
                    credentials_encrypted="unused",
                    credentials_salt="unused",
                    credentials_nonce="unused",
                    enabled=True,
                )
            )
        uploads = []

        def upload(self, path, provider, filename):
            uploads.append(threading.current_thread() is threading.main_thread())
            raise OSError("bucket unreachable")

        monkeypatch.setattr(BackupCloudService, "upload", upload)

        response = drive(
            app_env, lambda client: create(client, cloud_provider_id="provider")
        )

        assert response.status_code == 200, response.text
        assert uploads == [False]
        assert rows(app_env) == [response.json()["backup_id"]]


def _fail(*args, **kwargs):
    raise OSError("injected failure")


class TestFailureCleanup:
    @pytest.mark.parametrize(
        "stage", ["dump", "encrypt", "checksum", "install", "metadata"]
    )
    def test_failure_leaves_nothing_behind_and_releases_the_lock(
        self, app_env, monkeypatch, stage
    ):
        service = app_env["service"]

        def partial_dump(self, path):
            Path(path).write_bytes(b"partial")
            _fail()

        with monkeypatch.context() as broken:
            owner, name, replacement = {
                "dump": (app_env["strategy"], "dump", partial_dump),
                "encrypt": (BackupEncryptionService, "encrypt_file", _fail),
                "checksum": (backup_creation_service, "compute_file_checksum", _fail),
                "install": (
                    backup_creation_service.BackupCreationService,
                    "_install_artifact",
                    _fail,
                ),
                "metadata": (service._metadata_store, "save_metadata_to_db", _fail),
            }[stage]
            broken.setattr(owner, name, replacement)

            async def scenario(client):
                return await create(client, encrypt="true", passphrase=PASSPHRASE)

            # The application's catch-all handler answers 500, then Starlette
            # re-raises for the server to log.
            transport = httpx.ASGITransport(
                app=app_env["app"], raise_app_exceptions=False
            )

            async def main():
                async with httpx.AsyncClient(
                    transport=transport,
                    base_url="http://testserver",
                    headers=app_env["headers"],
                ) as client:
                    await log_in(client)
                    return await scenario(client)

            response = asyncio.run(main())

        assert response.status_code == 500
        assert leftovers(app_env) == []
        assert rows(app_env) == []
        assert audit(app_env, "backup.create") == [("failure", "concurrencyadmin")]

        retry = drive(app_env, create)
        assert retry.status_code == 200, retry.text

    def test_sidecar_written_at_creation_is_not_replaced_by_a_listing(
        self, app_env, monkeypatch
    ):
        store = app_env["service"]._metadata_store
        full = {"backup_id": "backup_x", "encryption_salt": "aa"}
        store.write_metadata_file(full)
        store.ensure_metadata_file({"backup_id": "backup_x"})

        assert store.load_metadata_from_file("backup_x") == full
        assert leftovers(app_env) == ["backup_x_metadata.json"]
