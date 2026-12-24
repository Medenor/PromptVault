# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Lifecycle of the disposable application: seed once, serve fresh copies."""

import hashlib
import os
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from datetime import date
from pathlib import Path

import httpx

from . import SEED_REVISION
from .database import PostgresBackend, SqliteBackend
from .dataset import ADMIN, PASSWORD, USER, Dataset
from .seed import seed_database

HARNESS = Path(__file__).resolve().parent
CACHE_DIR = Path(tempfile.gettempdir()) / "promptvault-bench-cache"
# Never inherit application configuration or read the repository .env.
_ENV_ALLOWLIST = (
    "HOME",
    "TMPDIR",
    "LANG",
    "LC_ALL",
    "PLAYWRIGHT_BROWSERS_PATH",
    "SYSTEMROOT",
    "DOCKER_HOST",
    "DOCKER_CONTEXT",
    "DOCKER_CONFIG",
)


def app_python(app_root: Path) -> str:
    """The measured checkout's interpreter, else the harness one."""
    own = app_root / ".venv/bin/python"
    return str(own) if own.exists() else sys.executable


def base_env() -> dict[str, str]:
    return {k: os.environ[k] for k in _ENV_ALLOWLIST if k in os.environ}


class Server:
    """A running benchmark server and one access token per role."""

    def __init__(self, url: str, pid: int, data_dir: Path):
        self.url = url
        self.pid = pid
        self.data_dir = data_dir
        self.tokens: dict[str, str] = {}

    def login(self) -> None:
        for role, username in (("admin", ADMIN), ("user", USER)):
            response = httpx.post(
                f"{self.url}/api/auth/login",
                json={"username_or_email": username, "password": PASSWORD},
                timeout=30,
            )
            response.raise_for_status()
            self.tokens[role] = response.json()["access_token"]

    def headers(self, role: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.tokens[role]}"}


class Instance:
    """One engine, one seeded dataset, any number of fresh servers."""

    def __init__(self, engine: str, app_root: Path, dataset: Dataset):
        self.engine = engine
        self.app_root = app_root
        self.dataset = dataset
        self.python = app_python(app_root)
        self._tmp = tempfile.TemporaryDirectory(prefix="promptvault-bench-")
        self.scratch = Path(self._tmp.name)
        backend = SqliteBackend if engine == "sqlite" else PostgresBackend
        self.backend = backend(self.scratch)
        self.seed_seconds = 0.0
        self.cache_hit = False
        self._servers = 0

    def __enter__(self):
        try:
            for name in ("src", "dist", "alembic", "alembic.ini"):
                (self.scratch / name).symlink_to(self.app_root / name)
            (self.scratch / "scripts").mkdir()
            shutil.copy(
                self.app_root / "scripts/generate_jwt_keys.py", self.scratch / "scripts"
            )
            self.backend.__enter__()
            self._env = {
                **base_env(),
                "PYTHONPATH": str(self.app_root),
                "PATH": os.environ["PATH"],
                "ENVIRONMENT": "production",
                "AUTH_ENABLED": "true",
                "TOTP_ENCRYPTION_KEY": secrets.token_hex(32),
                "JWT_ACCESS_TOKEN_EXPIRE_SECONDS": "86400",
                "DISABLE_RATE_LIMITING": "true",
            }
            self._run("scripts/generate_jwt_keys.py")
            self._prepare_template()
        except BaseException:
            self.__exit__(None, None, None)
            raise
        return self

    def __exit__(self, *exc):
        try:
            self.backend.__exit__(*exc)
        finally:
            self._tmp.cleanup()

    def _run(self, *args: str, database_url: str | None = None) -> None:
        env = dict(self._env)
        if database_url:
            env["DATABASE_URL"] = database_url
        result = subprocess.run(
            [self.python, *args],
            cwd=self.scratch,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode:
            raise RuntimeError(f"{args} failed:\n{result.stdout}\n{result.stderr}")

    def _cache_file(self) -> Path:
        key = hashlib.sha256()
        for part in (
            self.dataset.digest(),
            SEED_REVISION,
            (HARNESS / "seed.py").read_text(),
            date.today().isoformat(),  # Trash ages are relative to seeding.
        ):
            key.update(part.encode())
        return CACHE_DIR / f"{key.hexdigest()[:24]}.db"

    def _prepare_template(self) -> None:
        started = time.monotonic()
        url = self.backend.template_url()
        cached = self._cache_file() if self.engine == "sqlite" else None
        if cached and cached.exists():
            shutil.copyfile(cached, self.backend.template)
            self.cache_hit = True
        else:
            self._run("-m", "alembic", "upgrade", SEED_REVISION, database_url=url)
            seed_database(url, self.dataset)
            if cached:
                CACHE_DIR.mkdir(mode=0o700, exist_ok=True)
                partial = cached.with_suffix(".partial")
                shutil.copyfile(self.backend.template, partial)
                partial.replace(cached)
        self._run("-m", "alembic", "upgrade", "head", database_url=url)
        self.seed_seconds = round(time.monotonic() - started, 1)

    @contextmanager
    def server(self):
        """Start the application on a fresh copy of the dataset."""
        self._servers += 1
        directory = self.scratch / f"run-{self._servers}"
        data_dir = directory / "data"
        data_dir.mkdir(parents=True)
        env = {
            **self._env,
            "DATABASE_URL": self.backend.fresh(data_dir),
            "PROMPTVAULT_DATA_DIR": str(data_dir),
            "PATH": self.backend.server_path(self.scratch),
        }
        # Binding first means an existing server can never be benchmarked.
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            listener.listen(512)
            port = listener.getsockname()[1]
            log = (directory / "server.log").open("w")
            process = subprocess.Popen(
                [
                    self.python,
                    "-P",
                    str(HARNESS / "launcher.py"),
                    str(self.app_root),
                    str(listener.fileno()),
                ],
                cwd=self.scratch,
                env=env,
                stdout=log,
                stderr=subprocess.STDOUT,
                pass_fds=(listener.fileno(),),
            )
        try:
            server = Server(f"http://127.0.0.1:{port}", process.pid, data_dir)
            self._wait(server, process, directory / "server.log")
            server.login()
            try:
                yield server
            except Exception:
                log.flush()
                tail = (directory / "server.log").read_text()[-6000:]
                app_log = data_dir / "logs/app.log"
                if app_log.exists():
                    tail += app_log.read_text()[-6000:]
                print(tail, file=sys.stderr)
                raise
        finally:
            process.send_signal(signal.SIGTERM)
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            log.close()
            shutil.rmtree(directory, ignore_errors=True)

    def _wait(self, server: Server, process: subprocess.Popen, log: Path) -> None:
        for _ in range(240):
            if process.poll() is not None:
                break
            try:
                httpx.get(f"{server.url}/api/health", timeout=1).raise_for_status()
                return
            except httpx.HTTPError:
                time.sleep(0.25)
        raise RuntimeError(f"Server did not start:\n{log.read_text()[-4000:]}")
