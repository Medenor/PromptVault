# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Resident memory of the server process tree, sampled with ``ps``."""

import subprocess
from threading import Event, Thread
from time import monotonic

INTERVAL_SECONDS = 0.1


def tree_rss_kb(table: str, root: int) -> int:
    """Sum RSS of ``root`` and its descendants from ``ps -o pid,ppid,rss``."""
    rows = [tuple(map(int, line.split())) for line in table.split("\n") if line.strip()]
    members = {root}
    while True:
        found = {pid for pid, parent, _ in rows if parent in members} - members
        if not found:
            break
        members |= found
    return sum(rss for pid, _, rss in rows if pid in members)


class RssSampler:
    """Background sampling of one process tree."""

    def __init__(self, pid: int):
        self.pid = pid
        self.samples: list[tuple[float, float]] = []
        self._stop = Event()
        self._thread = Thread(target=self._run, daemon=True)

    def __enter__(self):
        self._thread.start()
        return self

    def __exit__(self, *exc):
        self._stop.set()
        self._thread.join()

    def _run(self) -> None:
        while not self._stop.is_set():
            table = subprocess.run(
                ["ps", "-axo", "pid=,ppid=,rss="],
                capture_output=True,
                text=True,
                check=True,
            ).stdout
            kilobytes = tree_rss_kb(table, self.pid)
            if kilobytes:
                self.samples.append((monotonic(), kilobytes / 1024))
            self._stop.wait(INTERVAL_SECONDS)

    def peak_mb(self) -> float:
        """Highest sample so far (0 when nothing was sampled)."""
        return round(max((mb for _, mb in self.samples), default=0.0), 1)
