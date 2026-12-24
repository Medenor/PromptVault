# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Mutual exclusion between the operations that create, restore or remove backups.

One process-wide reentrant lock: a backup runs alone, and an operation that
creates a backup itself (restore, selective restore) takes the lock again on the
same thread without deadlocking. A second caller waits.

Threads block on ``backup_lock`` directly. Code on the event loop must use
``run_when_idle``, which waits without stopping the loop.
"""

import asyncio
import threading
from collections.abc import Callable
from functools import wraps

backup_lock = threading.RLock()

_POLL_SECONDS = 0.05


def exclusive[**P, T](function: Callable[P, T]) -> Callable[P, T]:
    """Run ``function`` while holding the backup lock."""

    @wraps(function)
    def locked(*args: P.args, **kwargs: P.kwargs) -> T:
        with backup_lock:
            return function(*args, **kwargs)

    return locked


async def run_when_idle[T](function: Callable[[], T]) -> T:
    """Wait for the backup lock, then run ``function`` on the event loop.

    For operations that must stay on the loop (a restore keeps other requests
    out while it replaces the database). ``function`` is synchronous, so no
    other coroutine of this thread can re-enter the lock while it is held.

    Args:
        function: Operation to run once no other backup operation is running.

    Returns:
        Whatever ``function`` returns.
    """
    while not backup_lock.acquire(blocking=False):
        await asyncio.sleep(_POLL_SECONDS)
    try:
        return function()
    finally:
        backup_lock.release()
