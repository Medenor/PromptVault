# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Run version diffs away from the event loop, with a thread as fallback."""

import asyncio
from concurrent.futures import BrokenExecutor, Executor

from src.services.logging_service import logging_service
from src.utils.diff_utils import compute_character_diffs, create_diff_executor

logger = logging_service.get_logger(__name__)

Pairs = list[tuple[str | None, str | None]]


class DiffRunner:
    """Compute diffs in a subinterpreter, or in a thread if that is impossible.

    A broken executor never recovers, and whatever stopped its interpreter would
    most likely stop the next one. So it is reported once and threads are used
    until the process restarts: comparisons keep working, but slow down other
    requests through the GIL.
    """

    def __init__(self, executor: Executor | None = None):
        """Initialize the runner.

        Args:
            executor: Executor to use instead of the default subinterpreter one
        """
        self._executor = executor or create_diff_executor()
        self._broken = False
        # One diff at a time in the fallback too: concurrent ones would share
        # their wall-clock budget and return coarser results.
        self._thread_turn = asyncio.Lock()

    async def run(self, pairs: Pairs) -> list[list[dict[str, str]]]:
        """Diff every ``(old, new)`` pair.

        Args:
            pairs: Texts to compare

        Returns:
            The operations of each pair, in order

        Raises:
            Exception: Whatever the diff itself raises
        """
        if not self._broken:
            try:
                return await asyncio.get_running_loop().run_in_executor(
                    self._executor, compute_character_diffs, pairs
                )
            except BrokenExecutor:
                self._give_up_on_executor()

        async with self._thread_turn:
            return await asyncio.to_thread(compute_character_diffs, pairs)

    def _give_up_on_executor(self) -> None:
        # Comparisons already queued fail together; only the first one reports.
        if self._broken:
            return
        self._broken = True
        logger.error(
            "Diff interpreter unavailable; comparing in a thread until restart",
            exc_info=True,
            extra={"event": "version.diff.executor_broken"},
        )
        self._executor.shutdown(wait=False)
