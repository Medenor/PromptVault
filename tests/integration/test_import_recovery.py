# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Merge duplicates, interrupted and retried imports, and reads during an import.

Every case runs ``import_worker.py`` in its own process against a database
file, or against PostgreSQL when ``DATABASE_URL`` points at one.
"""

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
WORKER = Path(__file__).with_name("import_worker.py")
PG_URL = os.environ.get("DATABASE_URL", "")
IMPORTER, OTHER, KILLED = "importer-id", "other-id", 9
MODES = ("append", "merge", "replace")


@pytest.fixture(
    params=[
        "sqlite",
        pytest.param(
            "postgresql",
            marks=pytest.mark.skipif(
                not PG_URL.startswith("postgresql"),
                reason="DATABASE_URL is not a PostgreSQL URL",
            ),
        ),
    ]
)
def run(request, tmp_path):
    """Run the worker; return its step results, or None when it was killed."""
    url = PG_URL
    if request.param == "sqlite":
        url = f"sqlite:///{tmp_path}/import.db"
    env = {
        **os.environ,
        "DATABASE_URL": url,
        "PROMPTVAULT_DATA_DIR": str(tmp_path),
        "PYTHONPATH": str(ROOT),
    }

    def worker(*steps, seed=None):
        specification = {"steps": list(steps)}
        if seed is not None:
            specification["seed"] = seed
        process = subprocess.run(
            [sys.executable, str(WORKER)],
            input=json.dumps(specification),
            env=env,
            cwd=tmp_path,
            capture_output=True,
            text=True,
            timeout=300,
            check=False,
        )
        if process.returncode == KILLED:
            return None
        assert process.returncode == 0, process.stderr[-4000:]
        line = process.stdout.rsplit("RESULT ", 1)[1]
        return json.loads(line)

    worker.engine = request.param
    return worker


def _rows(*titles, body="new body"):
    return [
        {"title": t, "prompt": body, "category": "Imported", "tags": ["a", "b"]}
        for t in titles
    ]


def _titles(state, status="active"):
    return [row[0] for row in state if row[1] == status]


LIBRARY = [
    {"title": "Mine"},
    {"title": "Theirs private", "owner": OTHER},
    {"title": "Shared with me", "owner": OTHER, "shared": True},
    {"title": "Legacy public", "owner": OTHER, "legacy_public": True},
    {"title": "Trashed", "trashed": True},
    {"title": "Skill title", "item_type": "skill"},
    {"title": "Case Title"},
]
LONG = "x" * 250
MIXED = _rows(
    "Mine",
    "Theirs private",
    "Shared with me",
    "Legacy public",
    "Trashed",
    "Skill title",
    "case title",
    " Mine ",
    "New",
    "New",
    " Padded ",
    " Padded ",
    "Padded",
    LONG,
    LONG,
    LONG[:200],
)
# Titles compare as submitted against titles as stored, so a title that
# storage trims or shortens is not recognised when submitted again.
ADDED_FOR_IMPORTER = [
    "Theirs private",
    "Trashed",
    "Skill title",
    "case title",
    "Mine",
    "New",
    "Padded",
    "Padded",
    LONG[:200],
    LONG[:200],
]


@pytest.mark.parametrize("visible_to", [IMPORTER, None])
def test_merge_matches_the_row_by_row_reload(run, visible_to):
    results = {}
    for mode in ("reference_merge", "merge"):
        step = {"mode": mode, "rows": MIXED, "visible_to": visible_to}
        (results[mode],) = run(step, seed=LIBRARY)

    assert results["merge"]["state"] == results["reference_merge"]["state"]
    assert results["merge"]["added"] == results["reference_merge"]["added"]
    expected = list(ADDED_FOR_IMPORTER)
    if visible_to is None:
        expected.remove("Theirs private")
    added = results["merge"]["state"][len(LIBRARY) :]
    assert [row[0] for row in added] == expected


def test_merge_queries_do_not_grow_with_the_library_per_row(run):
    library = [{"title": f"Old {n}"} for n in range(40)]
    skipped = _rows(*[f"Old {n}" for n in range(40)])
    new = _rows(*[f"New {n}" for n in range(20)])
    first, second = run(
        {"mode": "merge", "rows": skipped},
        {"mode": "merge", "rows": new},
        seed=library,
    )

    assert first["added"] == 0
    assert first["queries"] <= 2
    assert second["added"] == 20
    assert second["queries"] <= 1 + 14 * 20


SEED = [{"title": "Old 1"}, {"title": "Old 2"}]
FILE = _rows("Old 1", "New 1", "New 2", "New 2", "New 3", "New 4")
WRITTEN = {
    "append": ["Old 1", "New 1", "New 2", "New 2", "New 3", "New 4"],
    "merge": ["New 1", "New 2", "New 3", "New 4"],
    "replace": ["Old 1", "New 1", "New 2", "New 2", "New 3", "New 4"],
}


def _expected(mode, interrupted_at):
    """Active titles after an interruption, and after importing the file again."""
    written = WRITTEN[mode]
    if mode == "replace":
        return ["Old 1", "Old 2"], written
    prefix = ["Old 1", "Old 2"] + written[: interrupted_at - 1]
    if mode == "append":
        return prefix, prefix + written
    return prefix, ["Old 1", "Old 2"] + written


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize("point", ["first", "middle", "last"])
def test_failed_import_and_retry(run, mode, point):
    total = len(WRITTEN[mode])
    at = {"first": 1, "middle": total // 2 + 1, "last": total}[point]
    step = {"mode": mode, "rows": FILE}
    failed, retried = run(
        {**step, "fault": {"kind": "raise", "at": at}}, step, seed=SEED
    )
    after_failure, after_retry = _expected(mode, at)

    assert failed["error"] == "DataPersistenceError"
    assert _titles(failed["state"]) == after_failure
    assert failed["created_audits"] == len(after_failure) - len(SEED)
    assert "error" not in retried
    assert _titles(retried["state"]) == after_retry
    # Replace keeps the displaced prompts recoverable, and only on success.
    displaced = ["Old 1", "Old 2"] if mode == "replace" else []
    assert _titles(failed["state"], "trashed") == []
    assert _titles(retried["state"], "trashed") == displaced
    # Every stored prompt is whole: one version, on main.
    assert all(row[5:] == [1, True] for row in retried["state"])


@pytest.mark.parametrize("mode", MODES)
def test_killed_import_and_retry(run, mode):
    step = {"mode": mode, "rows": FILE}
    at = len(WRITTEN[mode]) // 2 + 1
    assert run({**step, "fault": {"kind": "kill", "at": at}}, seed=SEED) is None
    (retried,) = run(step)

    assert _titles(retried["state"]) == _expected(mode, at)[1]
    assert all(row[5:] == [1, True] for row in retried["state"])


@pytest.mark.parametrize("mode", MODES)
def test_library_stays_readable_during_an_import(run, mode):
    # Far more than SQLite's default 2 MB page cache.
    body = "word " * 6000
    seed = [{"title": f"Old {n:02d}", "prompt": body} for n in range(60)]
    rows = _rows(*[f"New {n:02d}" for n in range(120)], body=body)
    (result,) = run(
        {"mode": mode, "rows": rows, "fault": {"kind": "read", "at": 120}}, seed=seed
    )

    assert "error" not in result
    old = [item["title"] for item in seed]
    before = [] if mode == "replace" else [row["title"] for row in rows[:119]]
    assert result["read"] == sorted(old + before)
    if run.engine == "sqlite":
        assert result["cache_spill"] > 0, "the pooled connection was not restored"


def test_replace_backs_up_the_old_library_before_writing(run):
    (result,) = run({"mode": "replace", "rows": FILE}, seed=SEED)

    assert "error" not in result
    if run.engine == "sqlite":
        assert result["backup_at_first_write"] == [["Old 1", "Old 2"]]


def test_replace_waits_for_a_running_backup_without_a_write_lock(run):
    if run.engine != "sqlite":
        pytest.skip("the PostgreSQL backup is stubbed here")
    (result,) = run(
        {"mode": "replace", "rows": FILE, "fault": {"kind": "backup_busy"}}, seed=SEED
    )

    assert "error" not in result
    assert result["writable_while_waiting"]
    assert result["writes_before_release"] == 0
    assert result["backup_at_first_write"] == [["Old 1", "Old 2"]]


def test_replace_without_a_backup_writes_nothing(run):
    (result,) = run(
        {"mode": "replace", "rows": FILE, "fault": {"kind": "backup"}}, seed=SEED
    )

    assert result["error"] == "BackupError"
    assert "writes" not in result
    assert _titles(result["state"]) == ["Old 1", "Old 2"]
    assert _titles(result["state"], "trashed") == []
