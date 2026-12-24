# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Describe the machine and code without hostnames, user names or paths."""

import os
import platform
import sqlite3
import subprocess
import sys
from pathlib import Path


def _output(*command: str, cwd: Path | None = None) -> str:
    try:
        return subprocess.run(
            command, cwd=cwd, capture_output=True, text=True, check=True
        ).stdout.strip()
    except OSError, subprocess.CalledProcessError:
        return ""


def _cpu() -> str:
    if sys.platform == "darwin":
        return _output("sysctl", "-n", "machdep.cpu.brand_string")
    info = Path("/proc/cpuinfo")
    if info.exists():
        for line in info.read_text().splitlines():
            if line.startswith("model name"):
                return line.split(":", 1)[1].strip()
    return platform.processor()


def describe(python: str) -> dict:
    """Facts that decide whether two result files are comparable."""
    memory = os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES")
    return {
        "os": f"{platform.system()} {platform.release()}",
        "machine": platform.machine(),
        "cpu": _cpu(),
        "cpus": os.cpu_count(),
        "memory_gb": round(memory / 1024**3, 1),
        "python": _output(
            python, "-c", "import platform as p;print(p.python_version())"
        ),
        "node": _output("node", "--version"),
        "sqlite": (
            sqlite3.sqlite_version
            if python == sys.executable
            else _output(python, "-c", "import sqlite3;print(sqlite3.sqlite_version)")
        ),
        "docker_server": _output(
            "docker", "version", "--format", "{{.Server.Version}}"
        ),
    }


def load_average() -> list[float]:
    return [round(value, 1) for value in os.getloadavg()]


def git_state(root: Path) -> dict:
    """Commit, dirty flag and the tree hash of the measured application code."""
    return {
        "sha": _output("git", "rev-parse", "HEAD", cwd=root),
        "dirty": bool(_output("git", "status", "--porcelain", cwd=root)),
        "src_tree": _output("git", "rev-parse", "HEAD:src", cwd=root),
        "src_dirty": bool(
            _output("git", "status", "--porcelain", "--", "src", "alembic", cwd=root)
        ),
    }
