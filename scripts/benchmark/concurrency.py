# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""First library page latency while backup, import and version comparison run.

The probe is open loop: request *i* is due at ``start + i * interval`` whether
or not earlier ones have returned, and its latency counts from that due time.
"""

import asyncio
import json
from dataclasses import dataclass
from time import monotonic

import httpx

from .dataset import Dataset, import_payload
from .metrics import Probe, overlapping, percentile, summarize_probes
from .sampler import RssSampler

PROBE_INTERVAL = 0.25
PROBE_PATH = "/api/prompts"
PROBE_TIMEOUT = 120.0
SETTLE_SECONDS = 2.0
IDLE_SECONDS = 20.0
GAP_SECONDS = 1.0
# Both limits of POST /api/import: MAX_IMPORT_ROWS and MAX_FILE_SIZE_BYTES.
IMPORT_ROWS = 1000
IMPORT_MAX_BYTES = 10 * 1024 * 1024
# Merge skips this share of its file: titles the library already holds.
MERGE_EXISTING_SHARE = 0.5


@dataclass(frozen=True)
class Plan:
    """How often one operation repeats.

    ``fresh_server`` restores the dataset before every repeat.
    """

    min_runs: int
    max_runs: int
    min_busy_seconds: float
    fresh_server: bool = False


PLANS = {
    "concurrency.idle": None,
    "concurrency.backup": Plan(5, 30, 15.0),
    "concurrency.import_append": Plan(3, 3, 0.0),
    # Replace empties the library, so it always starts from the seeded copy.
    "concurrency.import_replace": Plan(3, 3, 0.0, fresh_server=True),
    # A second merge of the same file would add nothing, so each run is fresh.
    "concurrency.import_merge": Plan(3, 3, 0.0, fresh_server=True),
    # First against last version of a long history: the slowest comparison.
    "concurrency.compare": Plan(5, 30, 15.0),
}


def _checked(response: httpx.Response) -> None:
    if response.status_code != 200:
        raise RuntimeError(f"HTTP {response.status_code}: {response.text[:500]}")


def _backup(client: httpx.Client, headers: dict) -> None:
    response = client.post("/api/backups", headers=headers, data={"name": "bench"})
    _checked(response)


def merge_payload(dataset: Dataset, rows: int) -> tuple[bytes, int]:
    """An import file for merge mode, and the number of rows it should add.

    Every other row takes the title of an active seeded prompt, all of which
    the importing administrator sees.
    """
    titles = dict.fromkeys(
        row["title"]
        for row in dataset.tables["prompts"]
        if row["item_type"] == "prompt" and row["trashed_days_ago"] is None
    )
    records = json.loads(import_payload(rows))
    existing = list(titles)[: int(rows * MERGE_EXISTING_SHARE)]
    for record, title in zip(records[1::2], existing, strict=False):
        record["title"] = title
    return json.dumps(records).encode(), rows - min(len(existing), rows // 2)


def _import(mode: str, payload: bytes, added: int = IMPORT_ROWS):
    def operation(client: httpx.Client, headers: dict) -> None:
        response = client.post(
            "/api/import",
            headers=headers,
            data={"mode": mode},
            files={"file": ("bench.json", payload, "application/json")},
        )
        _checked(response)
        if response.json()["added_count"] != added:
            raise RuntimeError(f"Import added {response.json()['added_count']} rows")

    return operation


def _compare(long_prompt: dict):
    def operation(client: httpx.Client, headers: dict) -> None:
        response = client.get(
            f"/api/prompts/{long_prompt['id']}/versions/compare",
            headers=headers,
            params={
                "v1": long_prompt["first_version"],
                "v2": long_prompt["last_version"],
            },
        )
        _checked(response)

    return operation


def operations(dataset: Dataset, merge_rows: int = IMPORT_ROWS) -> dict:
    """The blocking call behind each scenario."""
    payload = import_payload(IMPORT_ROWS)
    merge, merged = merge_payload(dataset, merge_rows)
    if max(len(payload), len(merge)) > IMPORT_MAX_BYTES:
        raise RuntimeError("Import payload exceeds the upload limit")
    return {
        "concurrency.backup": _backup,
        "concurrency.import_append": _import("append", payload),
        "concurrency.import_replace": _import("replace", payload),
        "concurrency.import_merge": _import("merge", merge, merged),
        "concurrency.compare": _compare(dataset.special["long_prompt"]),
    }


async def _probe(client, headers, intended: float, results: list[Probe]) -> None:
    try:
        response = await client.get(PROBE_PATH, headers=headers)
        ok = response.status_code == 200
    except httpx.HTTPError:
        ok = False
    results.append(Probe(intended, monotonic(), ok))


async def open_loop(
    client, headers, stop: asyncio.Event, interval: float = PROBE_INTERVAL
) -> list[Probe]:
    """Send probes on a fixed schedule until ``stop``."""
    results: list[Probe] = []
    tasks = []
    start = monotonic()
    index = 0
    while not stop.is_set():
        intended = start + index * interval
        await asyncio.sleep(max(0.0, intended - monotonic()))
        tasks.append(asyncio.create_task(_probe(client, headers, intended, results)))
        index += 1
    await asyncio.gather(*tasks)
    return sorted(results, key=lambda probe: probe.intended)


async def _drive(server, plan: Plan | None, operation, quick: bool):
    """Probe one server while running the operation.

    Returns the probes and the ``(start, end)`` window of each operation.
    """
    limits = httpx.Limits(max_connections=1000)
    async with httpx.AsyncClient(
        base_url=server.url, timeout=PROBE_TIMEOUT, limits=limits
    ) as client:
        headers = server.headers("admin")
        for _ in range(3):
            (await client.get(PROBE_PATH, headers=headers)).raise_for_status()
        await asyncio.sleep(SETTLE_SECONDS)
        stop = asyncio.Event()
        windows: list[tuple[float, float]] = []
        prober = asyncio.create_task(open_loop(client, headers, stop))
        await asyncio.sleep(SETTLE_SECONDS)
        if plan is None:
            await asyncio.sleep(3 if quick else IDLE_SECONDS)
        else:
            with httpx.Client(base_url=server.url, timeout=900) as blocking:
                runs, busy = 0, 0.0
                max_runs = 1 if plan.fresh_server else plan.max_runs
                while runs < max_runs:
                    started = monotonic()
                    await asyncio.to_thread(
                        operation, blocking, server.headers("admin")
                    )
                    windows.append((started, monotonic()))
                    runs += 1
                    busy += windows[-1][1] - started
                    await asyncio.sleep(GAP_SECONDS)
                    if runs >= plan.min_runs and busy >= plan.min_busy_seconds:
                        break
        stop.set()
        return await prober, windows


def run(instance, key: str, quick: bool = False, merge_rows: int = IMPORT_ROWS) -> dict:
    """Run one responsiveness scenario and summarise it."""
    plan = PLANS[key]
    operation = None if plan is None else operations(instance.dataset, merge_rows)[key]
    servers = 1
    if plan is not None and plan.fresh_server:
        servers = 1 if quick else plan.min_runs
    if quick and plan is not None and not plan.fresh_server:
        plan = Plan(1, 1, 0.0)
    probes: list[Probe] = []
    durations: list[float] = []
    idle_rss: list[float] = []
    peak_rss: list[float] = []
    for _ in range(servers):
        with instance.server() as server, RssSampler(server.pid) as sampler:
            found, windows = asyncio.run(_drive(server, plan, operation, quick))
        # Idle memory is what the warmed-up server used before the operation.
        before = windows[0][0] if windows else sampler.samples[-1][0]
        quiet = [
            mb for at, mb in sampler.samples if before - SETTLE_SECONDS <= at < before
        ]
        idle_rss.append(percentile(quiet, 0.5))
        if windows:
            busy = [
                mb
                for at, mb in sampler.samples
                if any(start <= at <= end + 0.2 for start, end in windows)
            ]
            peak_rss.append(max(busy, default=idle_rss[-1]))
            durations += [(end - start) * 1000 for start, end in windows]
            probes += overlapping(found, windows)
        else:
            peak_rss.append(max(quiet))
            probes += found
    metrics = summarize_probes(probes)
    if key == "concurrency.import_merge":
        metrics["merge_rows"] = merge_rows
    metrics["idle_rss_mb"] = round(percentile(idle_rss, 0.5), 1)
    metrics["peak_rss_mb"] = round(max(peak_rss), 1)
    if durations:
        metrics["operations"] = len(durations)
        metrics["operation_p50_ms"] = round(percentile(durations, 0.5), 1)
        metrics["operation_max_ms"] = round(max(durations), 1)
    return metrics
