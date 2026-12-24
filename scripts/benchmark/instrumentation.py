# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Per-request counters for the disposable benchmark server.

The counters are one mutable object held in a context variable. The thread
pool and ``asyncio.to_thread`` copy the context, so work done off the event
loop adds to the same object.
"""

import json
from contextvars import ContextVar
from dataclasses import asdict, dataclass
from threading import Lock
from time import perf_counter

from sqlalchemy import event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Mapper

STATS_PATH = "/__bench__/stats"


@dataclass
class Counters:
    """Database work of one request."""

    queries: int = 0
    sql_ms: float = 0.0
    orm: int = 0
    rows: int = 0


current: ContextVar[Counters | None] = ContextVar("bench_counters", default=None)


class CountingCursor:
    """DB-API cursor wrapper that counts the rows handed to SQLAlchemy."""

    def __init__(self, cursor, counters: Counters):
        self._cursor = cursor
        self._counters = counters

    def fetchone(self):
        row = self._cursor.fetchone()
        if row is not None:
            self._counters.rows += 1
        return row

    def fetchmany(self, *args, **kwargs):
        rows = self._cursor.fetchmany(*args, **kwargs)
        self._counters.rows += len(rows)
        return rows

    def fetchall(self):
        rows = self._cursor.fetchall()
        self._counters.rows += len(rows)
        return rows

    def __iter__(self):
        for row in self._cursor:
            self._counters.rows += 1
            yield row

    def __getattr__(self, name):
        return getattr(self._cursor, name)


def _before(conn, cursor, statement, parameters, context, executemany):
    if current.get() is not None and context is not None:
        context._bench_started = perf_counter()


def _after(conn, cursor, statement, parameters, context, executemany):
    counters = current.get()
    if counters is None or context is None:
        return
    counters.queries += 1
    started = getattr(context, "_bench_started", None)
    if started is not None:
        counters.sql_ms += (perf_counter() - started) * 1000
    # The result object is built from context.cursor after this event.
    if context.cursor is cursor:
        context.cursor = CountingCursor(cursor, counters)


def _loaded(target, context):
    counters = current.get()
    if counters is not None:
        counters.orm += 1


def install_listeners() -> None:
    """Listen on every engine and mapper of this process."""
    for target, name, listener in (
        (Engine, "before_cursor_execute", _before),
        (Engine, "after_cursor_execute", _after),
        (Mapper, "load", _loaded),
    ):
        if not event.contains(target, name, listener):
            event.listen(target, name, listener)


class BenchMiddleware:
    """Outermost ASGI wrapper: ``X-Bench-*`` headers and running totals.

    Headers report the work done before the response started. The totals behind
    :data:`STATS_PATH` also include body bytes and are read by the browser runs.
    """

    def __init__(self, app):
        self.app = app
        self._lock = Lock()
        self.totals = {"requests": 0, "response_bytes": 0, "queries": 0}

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        if scope["path"] == STATS_PATH:
            await self._stats(send)
            return
        counters = Counters()
        token = current.set(counters)
        started = perf_counter()
        sent = 0

        async def wrapped(message):
            nonlocal sent
            if message["type"] == "http.response.start":
                values = asdict(counters)
                values["app_ms"] = (perf_counter() - started) * 1000
                headers = list(message.get("headers", []))
                headers += [
                    (
                        f"x-bench-{key.replace('_', '-')}".encode(),
                        f"{value:.3f}".encode(),
                    )
                    for key, value in values.items()
                ]
                message = {**message, "headers": headers}
            elif message["type"] == "http.response.body":
                sent += len(message.get("body", b""))
            await send(message)

        try:
            await self.app(scope, receive, wrapped)
        finally:
            current.reset(token)
            with self._lock:
                self.totals["requests"] += 1
                self.totals["response_bytes"] += sent
                self.totals["queries"] += counters.queries

    async def _stats(self, send):
        with self._lock:
            body = json.dumps(self.totals).encode()
        await send(
            {
                "type": "http.response.start",
                "status": 200,
                "headers": [
                    (b"content-type", b"application/json"),
                    (b"cache-control", b"no-store"),
                ],
            }
        )
        await send({"type": "http.response.body", "body": body})
