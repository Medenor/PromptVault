# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Tests for the benchmark harness in ``scripts/benchmark``."""

import asyncio
import copy
import json
import time
from pathlib import Path

import httpx
import pytest
from sqlalchemy import Column, Integer, create_engine, event, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapper, Session
from sqlalchemy.pool import StaticPool
from starlette.applications import Starlette
from starlette.responses import PlainTextResponse
from starlette.routing import Route

from scripts.benchmark import api_scenarios, instrumentation, textgen
from scripts.benchmark.cli import scenario_names
from scripts.benchmark.cli import select as select_scenarios
from scripts.benchmark.concurrency import merge_payload, open_loop
from scripts.benchmark.dataset import PROFILES, Dataset, import_payload
from scripts.benchmark.instance import Instance
from scripts.benchmark.metrics import (
    Probe,
    overlapping,
    percentile,
    summarize_probes,
    timing,
)
from scripts.benchmark.report import Incomparable, compare, markdown
from scripts.benchmark.sampler import tree_rss_kb

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def dataset():
    return Dataset(PROFILES["small"])


def test_same_seed_gives_same_content(dataset):
    assert Dataset(PROFILES["small"]).digest() == dataset.digest()
    assert Dataset(PROFILES["small"], seed=1).digest() != dataset.digest()
    assert import_payload(5) == import_payload(5)


def test_dataset_covers_the_access_mix(dataset):
    assert set(dataset.access) == {
        "owned_by_user",
        "owned_by_admin",
        "shared_read",
        "shared_edit",
        "legacy_public",
        "revoked",
        "private",
        "trashed",
    }
    long = dataset.special["long_prompt"]
    assert long["versions"] == PROFILES["small"].long_versions
    assert any(textgen.RARE_TERM in row["prompt"] for row in dataset.tables["prompts"])


def test_merge_file_repeats_library_titles_in_every_other_row(dataset):
    payload, added = merge_payload(dataset, 10)
    titles = [row["title"] for row in json.loads(payload)]
    library = {
        row["title"]
        for row in dataset.tables["prompts"]
        if row["item_type"] == "prompt" and row["trashed_days_ago"] is None
    }

    assert added == 5
    assert [title in library for title in titles] == [False, True] * 5


def test_percentiles_are_observed_values():
    values = list(range(1, 101))
    assert percentile(values, 0.5) == 50
    assert percentile(values, 0.95) == 95
    assert percentile([7.0], 0.95) == 7.0
    assert timing([1, 2, 3]) == {"p50_ms": 2, "p95_ms": 3, "max_ms": 3}
    with pytest.raises(ValueError):
        percentile([], 0.5)


def test_probe_accounting_counts_waiting_and_overlap():
    probes = [
        Probe(intended=0.0, finished=0.1, ok=True),
        Probe(intended=1.0, finished=3.0, ok=True),
        Probe(intended=2.0, finished=2.1, ok=False),
        Probe(intended=9.0, finished=9.1, ok=True),
    ]
    during = overlapping(probes, [(1.5, 2.5)])
    assert during == probes[1:3]
    summary = summarize_probes(during)
    assert summary["probes"] == 2
    assert summary["failures"] == 1
    assert summary["probe_max_ms"] == 2000


def test_open_loop_does_not_hide_a_blocked_server():
    class BlockingOnce:
        calls = 0

        async def get(self, path, headers):
            self.calls += 1
            if self.calls == 1:
                time.sleep(0.3)  # blocks the loop, so later probes start late
            return httpx.Response(200)

    async def drive():
        stop = asyncio.Event()
        asyncio.get_running_loop().call_later(0.4, stop.set)
        return await open_loop(BlockingOnce(), {}, stop, interval=0.05)

    probes = asyncio.run(drive())
    # Probes due during the stall are still sent and carry the wait.
    assert len(probes) >= 6
    assert probes[1].latency_ms > 150


class _Base(DeclarativeBase):
    pass


class _Item(_Base):
    __tablename__ = "items"
    id = Column(Integer, primary_key=True)


@pytest.fixture
def counted_app():
    engine = create_engine(
        "sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False}
    )
    _Base.metadata.create_all(engine)
    with Session(engine) as session:
        session.add_all(_Item(id=n) for n in range(1, 4))
        session.commit()

    def work():
        with Session(engine) as session:
            session.scalars(select(_Item)).all()  # 3 ORM instances, 3 rows
            session.execute(text("SELECT id FROM items")).fetchone()  # 1 row
            list(session.execute(text("SELECT id FROM items")))  # 3 rows
        return PlainTextResponse("ok")

    async def on_loop(request):
        return work()

    def in_pool(request):
        return work()

    async def in_thread(request):
        return await asyncio.to_thread(work)

    app = Starlette(
        routes=[
            Route("/async", on_loop),
            Route("/sync", in_pool),
            Route("/thread", in_thread),
        ]
    )
    added = [
        entry
        for entry in (
            (Engine, "before_cursor_execute", instrumentation._before),
            (Engine, "after_cursor_execute", instrumentation._after),
            (Mapper, "load", instrumentation._loaded),
        )
        if not event.contains(*entry)
    ]
    instrumentation.install_listeners()
    yield instrumentation.BenchMiddleware(app)
    for entry in added:
        event.remove(*entry)
    engine.dispose()


def test_counters_follow_work_onto_other_threads(counted_app):
    async def drive():
        transport = httpx.ASGITransport(app=counted_app)
        async with httpx.AsyncClient(
            transport=transport, base_url="http://bench"
        ) as client:
            for path in ("/async", "/sync", "/thread"):
                headers = (await client.get(path)).headers
                assert float(headers["x-bench-queries"]) == 3, path
                assert float(headers["x-bench-orm"]) == 3, path
                assert float(headers["x-bench-rows"]) == 7, path
                assert float(headers["x-bench-sql-ms"]) >= 0
            return (await client.get(instrumentation.STATS_PATH)).json()

    totals = asyncio.run(drive())
    assert totals == {"requests": 3, "response_bytes": 6, "queries": 9}


def _result(dataset):
    return {
        "schema_version": 1,
        "app_version": "1.22.0",
        "git": {
            "sha": "a" * 40,
            "dirty": False,
            "src_tree": "b" * 40,
            "src_dirty": False,
        },
        "dataset": dataset.summary(),
        "settings": {"samples": 40, "browser_samples": 10},
        "environment": {"cpu": "test", "python": "3.14"},
        "load": {"start": [0], "end": [0]},
        "engines": {"sqlite": {"scenarios": {"api.x.user": {"p95_ms": 10.0}}}},
    }


def test_compare_reports_deltas_and_warns(dataset):
    base = _result(dataset)
    head = copy.deepcopy(base)
    head["engines"]["sqlite"]["scenarios"]["api.x.user"]["p95_ms"] = 5.0
    head["environment"]["cpu"] = "other"
    output = compare(base, head)
    assert "-50.0%" in output
    assert "environment cpu differs" in output
    assert "api.x" not in markdown(base).split("## sqlite")[0]
    assert "x.user" in markdown(base)


@pytest.mark.parametrize("field", ["digest", "profile"])
def test_compare_refuses_a_different_workload(dataset, field):
    base = _result(dataset)
    head = copy.deepcopy(base)
    if field == "digest":
        head["dataset"]["digest"] = "0"
    else:
        head["dataset"]["profile"]["name"] = "baseline"
    with pytest.raises(Incomparable):
        compare(base, head)


def test_scenario_selection_is_by_prefix(dataset):
    names = scenario_names(dataset.special)
    assert select_scenarios(names, ["api.search_rare"]) == [
        "api.search_rare.admin",
        "api.search_rare.user",
    ]
    assert select_scenarios(names, []) == names
    with pytest.raises(ValueError):
        select_scenarios(names, ["nothing"])


def test_memory_is_summed_over_the_process_tree():
    table = "1 0 10\n2 1 20\n3 2 30\n4 0 40\n"
    assert tree_rss_kb(table, 1) == 60


def test_small_profile_serves_search_and_history_on_sqlite(dataset):
    with (
        Instance("sqlite", ROOT, dataset) as instance,
        instance.server() as server,
        httpx.Client(base_url=server.url, timeout=60) as client,
    ):
        wanted = ("search_rare", "search_broad_ranked", "history_first_page")
        for scenario in api_scenarios.scenarios(dataset.special):
            if scenario.name not in wanted or scenario.role != "user":
                continue
            sample = api_scenarios.measure(
                client, server.headers("user"), scenario.path
            )
            assert sample["queries"] > 0 and sample["rows"] > 0, scenario.name
            assert sample.get("result_total", 1) > 0, scenario.name
