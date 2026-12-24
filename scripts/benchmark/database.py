# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Disposable databases: SQLite files and a throwaway PostgreSQL container.

Only containers this module creates are ever touched.
"""

import os
import secrets
import shlex
import shutil
import subprocess
import sys
import time
from pathlib import Path

IMAGE = "postgres:15-alpine"
PREFIX = "promptvault-bench-"

_SHIM = '''\
"""Run pg_dump inside the benchmark container, writing to a host file."""

import subprocess
import sys

args = iter(sys.argv[1:])
target, rest = None, []
for arg in args:
    if arg == "--file":
        target = next(args)
    else:
        if arg.startswith("postgresql://"):
            arg = arg.replace("@127.0.0.1:{port}/", "@127.0.0.1:5432/")
        rest.append(arg)
command = ["docker", "exec", "-i", "{container}", "pg_dump", *rest]
if target is None:
    sys.exit(subprocess.run(command).returncode)
with open(target, "wb") as output:
    sys.exit(subprocess.run(command, stdout=output).returncode)
'''


class SqliteBackend:
    """One seeded file, copied for every fresh server."""

    name = "sqlite"
    info: dict = {}

    def __init__(self, directory: Path):
        self.template = directory / "template.db"

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return None

    def template_url(self) -> str:
        return f"sqlite:///{self.template}"

    def fresh(self, directory: Path) -> str:
        """Copy the seeded database into ``directory`` and return its URL."""
        target = directory / "bench.db"
        shutil.copyfile(self.template, target)
        return f"sqlite:///{target}"

    def server_path(self, directory: Path) -> str:
        return os.environ["PATH"]


class PostgresBackend:
    """``docker run --rm`` PostgreSQL with tmpfs data and a random local port."""

    name = "postgres"

    def __init__(self, directory: Path):
        self.directory = directory
        self.container = PREFIX + secrets.token_hex(6)
        self.password = secrets.token_hex(16)
        self.port = 0
        self.info: dict = {}
        self._databases = 0

    def __enter__(self):
        try:
            self._start()
        except BaseException:
            self.__exit__(None, None, None)
            raise
        return self

    def __exit__(self, *exc):
        # -v also removes the anonymous volume, should the image declare one.
        subprocess.run(
            ["docker", "rm", "-f", "-v", self.container],
            capture_output=True,
            check=False,
        )

    def _docker(self, *args: str) -> str:
        return subprocess.run(
            ["docker", *args], capture_output=True, text=True, check=True
        ).stdout.strip()

    def _start(self) -> None:
        self._docker(
            "run",
            "--rm",
            "-d",
            "--name",
            self.container,
            "-e",
            "POSTGRES_USER=bench",
            "-e",
            f"POSTGRES_PASSWORD={self.password}",
            "-e",
            "POSTGRES_DB=bench_template",
            "-p",
            "127.0.0.1::5432",
            "--tmpfs",
            "/var/lib/postgresql/data",
            IMAGE,
        )
        mapping = self._docker("port", self.container, "5432/tcp").splitlines()[0]
        self.port = int(mapping.rsplit(":", 1)[1])
        import psycopg

        # The entrypoint's temporary server listens on a socket only, so a TCP
        # connection succeeds only once initialisation has finished.
        for _ in range(120):
            try:
                with psycopg.connect(self._libpq("bench_template")) as connection:
                    self.info["postgresql"] = connection.execute(
                        "SHOW server_version"
                    ).fetchone()[0]
                return
            except psycopg.OperationalError:
                time.sleep(0.5)
        raise RuntimeError("PostgreSQL did not become ready")

    def _libpq(self, database: str) -> str:
        return f"postgresql://bench:{self.password}@127.0.0.1:{self.port}/{database}"

    def _url(self, database: str) -> str:
        return self._libpq(database).replace("postgresql://", "postgresql+psycopg://")

    def template_url(self) -> str:
        return self._url("bench_template")

    def fresh(self, directory: Path) -> str:
        """Create a new database from the seeded template."""
        import psycopg

        self._databases += 1
        name = f"bench_run_{self._databases}"
        with psycopg.connect(self._libpq("postgres"), autocommit=True) as admin:
            for old in range(1, self._databases):
                admin.execute(f"DROP DATABASE IF EXISTS bench_run_{old} WITH (FORCE)")
            admin.execute(f"CREATE DATABASE {name} TEMPLATE bench_template")
        return self._url(name)

    def server_path(self, directory: Path) -> str:
        """PATH for the server, adding a pg_dump shim when the host has none."""
        if shutil.which("pg_dump"):
            self.info["pg_dump"] = "host"
            return os.environ["PATH"]
        bin_dir = directory / "bin"
        if not bin_dir.exists():
            bin_dir.mkdir()
            script = bin_dir / "pg_dump_shim.py"
            script.write_text(
                _SHIM.replace("{port}", str(self.port)).replace(
                    "{container}", self.container
                )
            )
            wrapper = bin_dir / "pg_dump"
            wrapper.write_text(
                f"#!/bin/sh\nexec {shlex.quote(sys.executable)} -I "
                f'{shlex.quote(str(script))} "$@"\n'
            )
            wrapper.chmod(0o700)
            started = time.monotonic()
            subprocess.run([str(wrapper), "--version"], check=True, capture_output=True)
            self.info["pg_dump"] = "docker exec shim"
            self.info["pg_dump_shim_startup_ms"] = round(
                (time.monotonic() - started) * 1000, 1
            )
        return f"{bin_dir}{os.pathsep}{os.environ['PATH']}"
