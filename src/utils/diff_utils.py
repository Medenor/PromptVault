# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Utilities for computing text differences at character level."""

from concurrent.futures import InterpreterPoolExecutor
from pathlib import Path

import diff_match_patch as dmp_module

# Past this budget diff-match-patch stops refining and reports what is left as one
# deletion and one insertion. The operations still rebuild both texts.
DIFF_TIMEOUT_SECONDS = 1.0


def compute_character_diff(
    old_text: str | None, new_text: str | None
) -> list[dict[str, str]]:
    """Compute character-level differences between two text strings.

    Uses the diff-match-patch algorithm to compute precise character-level
    differences between old and new text versions. Returns a list of operations
    that transform old_text into new_text.

    Args:
        old_text: The original text (can be None or empty string).
        new_text: The modified text (can be None or empty string).

    Returns:
        A list of dictionaries representing diff operations. Each dictionary has:
        - "op": Operation type ("equal", "delete", or "insert")
        - "text": The text content for this operation

        Example:
            compute_character_diff("Hello world", "Hello world.")
            Returns:
            [
                {"op": "equal", "text": "Hello world"},
                {"op": "insert", "text": "."}
            ]

    Note:
        - None values are treated as empty strings
        - Empty strings are handled gracefully
        - The algorithm optimizes for human readability of diffs
    """
    # Handle None cases by converting to empty strings
    old_text = old_text or ""
    new_text = new_text or ""

    # Create diff_match_patch instance
    dmp = dmp_module.diff_match_patch()
    dmp.Diff_Timeout = DIFF_TIMEOUT_SECONDS

    # Compute the diff
    diffs = dmp.diff_main(old_text, new_text)

    # Optimize for human readability (cleanup semantic diffs)
    dmp.diff_cleanupSemantic(diffs)

    # Convert to our expected format
    result = []
    for operation, text in diffs:
        if operation == dmp_module.diff_match_patch.DIFF_EQUAL:
            op_type = "equal"
        elif operation == dmp_module.diff_match_patch.DIFF_DELETE:
            op_type = "delete"
        elif operation == dmp_module.diff_match_patch.DIFF_INSERT:
            op_type = "insert"
        else:
            # This should never happen, but handle defensively
            continue

        result.append({"op": op_type, "text": text})

    return result


def compute_character_diffs(
    pairs: list[tuple[str | None, str | None]],
) -> list[list[dict[str, str]]]:
    """Apply ``compute_character_diff`` to every ``(old, new)`` pair."""
    return [compute_character_diff(old, new) for old, new in pairs]


def create_diff_executor() -> InterpreterPoolExecutor:
    """Build the executor that runs diffs away from the event loop.

    A diff is pure Python and can use the CPU for DIFF_TIMEOUT_SECONDS. In a
    thread it would still slow every other request through the GIL; a
    subinterpreter has its own. There is a single worker so that comparisons
    do not share their wall-clock budget, which would make results coarser.
    Submit only functions of this module and plain data.

    Returns:
        An executor whose interpreter is created on first use.
    """
    # A subinterpreter does not see runtime changes to sys.path, so give it
    # the directory that holds the ``src`` package. Import this module there at
    # start, so a failure breaks the pool instead of failing every task.
    root = str(Path(__file__).resolve().parents[2])
    return InterpreterPoolExecutor(
        max_workers=1,
        initializer=exec,
        initargs=(f"import sys; sys.path.insert(0, {root!r}); import {__name__}",),
    )
