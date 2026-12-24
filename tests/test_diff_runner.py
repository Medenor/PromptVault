# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""The thread fallback of the diff runner."""

import asyncio
from concurrent.futures import InterpreterPoolExecutor
from unittest.mock import Mock

import pytest

from src.services import diff_runner
from src.utils.diff_utils import compute_character_diffs

PAIRS = [("Hello wrld", "Hello world"), (None, "New")]


def _broken_executor() -> InterpreterPoolExecutor:
    """An executor whose interpreter fails to import something on start."""
    return InterpreterPoolExecutor(
        max_workers=1, initializer=exec, initargs=("import no_such_module",)
    )


@pytest.fixture
def logger(monkeypatch) -> Mock:
    mock = Mock()
    monkeypatch.setattr(diff_runner, "logger", mock)
    return mock


def test_a_broken_executor_falls_back_to_a_thread_and_reports_once(logger):
    executor = _broken_executor()
    submit = Mock(wraps=executor.submit)
    executor.submit = submit
    runner = diff_runner.DiffRunner(executor)

    async def compare_twice_then_again():
        queued = await asyncio.gather(runner.run(PAIRS), runner.run(PAIRS))
        return [*queued, await runner.run(PAIRS)]

    results = asyncio.run(compare_twice_then_again())

    assert results == [compute_character_diffs(PAIRS)] * 3
    # Only the two queued before the failure was known reached the executor.
    assert submit.call_count == 2
    logger.error.assert_called_once()
    assert logger.error.call_args.kwargs["exc_info"] is True
    assert "Hello" not in str(logger.error.call_args)


def test_an_error_from_the_diff_is_raised_and_keeps_the_interpreter(logger):
    runner = diff_runner.DiffRunner()
    submit = Mock(wraps=runner._executor.submit)
    runner._executor.submit = submit

    with pytest.raises(TypeError):
        asyncio.run(runner.run([(1, 2)]))  # type: ignore[list-item]

    assert asyncio.run(runner.run(PAIRS)) == compute_character_diffs(PAIRS)
    assert submit.call_count == 2
    logger.error.assert_not_called()
    runner._executor.shutdown()
