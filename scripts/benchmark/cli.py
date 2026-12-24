# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Command line: run scenarios, or compare two result files."""

import argparse
import contextlib
import fcntl
import json
import signal
import subprocess
import sys
import tomllib
from datetime import UTC, datetime
from pathlib import Path

from . import SCHEMA_VERSION, api_scenarios, browser, concurrency, environment
from .dataset import DEFAULT_SEED, PROFILES, Dataset
from .instance import Instance
from .report import Incomparable, compare, markdown

ROOT = Path(__file__).resolve().parents[2]
# Shared by every checkout and user session on the machine.
LOCK_PATH = Path("/tmp/promptvault-benchmark.lock")


def scenario_names(special: dict) -> list[str]:
    return [
        *(s.key for s in api_scenarios.scenarios(special)),
        *concurrency.PLANS,
        *(browser.key(c) for c in browser.cells()),
    ]


def select(names: list[str], patterns: list[str]) -> list[str]:
    """Names matching any pattern as a prefix; every name without patterns.

    Raises:
        ValueError: A pattern matches nothing.
    """
    if not patterns:
        return names
    for pattern in patterns:
        if not any(name.startswith(pattern) for name in names):
            raise ValueError(f"No scenario starts with {pattern!r}")
    return [n for n in names if any(n.startswith(p) for p in patterns)]


@contextlib.contextmanager
def machine_lock():
    """Let concurrent invocations take turns, so they never measure together."""
    # Read-only is enough to lock, and works for a file another user created.
    with contextlib.suppress(FileExistsError):
        LOCK_PATH.touch(mode=0o644, exist_ok=False)
    with LOCK_PATH.open("r") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("Waiting for another benchmark run to finish...", flush=True)
            fcntl.flock(handle, fcntl.LOCK_EX)
        yield


def log(message: str) -> None:
    print(message, file=sys.stderr, flush=True)


def _with_load(measure, *args) -> dict:
    """Run one scenario and record the 1-minute load average around it."""
    before = environment.load_average()[0]
    metrics = measure(*args)
    after = environment.load_average()[0]
    return {**metrics, "load1_before": before, "load1_after": after}


def _run_engine(engine, args, app_root, dataset, names) -> tuple[dict, dict]:
    """Return the engine's results and the environment facts it discovered."""
    scenarios = {}
    info: dict = {}
    with Instance(engine, app_root, dataset) as instance:
        log(
            f"[{engine}] dataset ready in {instance.seed_seconds}s"
            f"{' (cached)' if instance.cache_hit else ''}"
        )
        api = [s for s in api_scenarios.scenarios(dataset.special) if s.key in names]
        if api:
            with instance.server() as server:
                for scenario in api:
                    if not api_scenarios.served(server, scenario):
                        log(f"[{engine}] {scenario.key} not served, skipped")
                        continue
                    scenarios[scenario.key] = _with_load(
                        api_scenarios.run, server, scenario, args.samples
                    )
                    log(f"[{engine}] {scenario.key} {scenarios[scenario.key]}")
        cells = [c for c in browser.cells() if browser.key(c) in names]
        if cells:
            with instance.server() as server:
                results, version, peak = browser.run(
                    server,
                    instance.scratch,
                    dataset.special,
                    cells,
                    args.browser_samples,
                )
            scenarios.update(results)
            info.update(browser=version, browser_run_server_peak_rss_mb=peak)
            for name, metrics in results.items():
                log(f"[{engine}] {name} {metrics}")
        # Imports and backups change the data, so they come last, each on a copy.
        for key in concurrency.PLANS:
            if key in names:
                scenarios[key] = _with_load(
                    concurrency.run, instance, key, args.quick, args.merge_rows
                )
                log(f"[{engine}] {key} {scenarios[key]}")
        info.update(instance.backend.info)
        python = instance.python
    server_info = {
        "scenarios": scenarios,
        "seed_seconds": instance.seed_seconds,
        "browser_run_server_peak_rss_mb": info.pop(
            "browser_run_server_peak_rss_mb", None
        ),
    }
    return server_info, {**info, **environment.describe(python)}


def run(args) -> int:
    app_root = args.app_root.resolve()
    if not args.no_build:
        subprocess.run(
            ["npm", "run", "build"], cwd=app_root, check=True, stdout=sys.stderr
        )
    dataset = Dataset(PROFILES[args.profile], args.seed)
    names = select(scenario_names(dataset.special), args.scenario)
    engines = ["sqlite", "postgres"] if args.engine == "both" else [args.engine]
    project = tomllib.loads((app_root / "pyproject.toml").read_text())
    result = {
        "schema_version": SCHEMA_VERSION,
        "created": datetime.now(UTC).isoformat(timespec="seconds"),
        "app_version": project["project"]["version"],
        "git": environment.git_state(app_root),
        "harness_sha": environment.git_state(ROOT)["sha"],
        "dataset": dataset.summary(),
        "settings": {
            "samples": args.samples,
            "browser_samples": args.browser_samples,
            "quick": args.quick,
            "probe_interval_ms": concurrency.PROBE_INTERVAL * 1000,
            "import_rows": concurrency.IMPORT_ROWS,
            "merge_rows": args.merge_rows,
            "mobile": browser.MOBILE,
        },
        "environment": {},
        "load": {"start": environment.load_average()},
        "engines": {},
    }
    for engine in engines:
        result["engines"][engine], facts = _run_engine(
            engine, args, app_root, dataset, names
        )
        result["environment"].update(facts)
    result["load"]["end"] = environment.load_average()
    output = args.output
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(result, indent=2) + "\n")
    output.with_suffix(".md").write_text(markdown(result))
    log(f"Wrote {output} and {output.with_suffix('.md')}")
    return 0


def parser() -> argparse.ArgumentParser:
    cli = argparse.ArgumentParser(
        prog="python -m scripts.benchmark",
        description="Benchmark a disposable PromptVault instance. "
        "Use 'compare BASE.json HEAD.json' to compare two result files.",
    )
    cli.add_argument("--engine", choices=("sqlite", "postgres", "both"), default="both")
    cli.add_argument(
        "--scenario",
        action="append",
        default=[],
        help="scenario name prefix, repeatable (see --list)",
    )
    cli.add_argument("--list", action="store_true", help="print scenario names")
    cli.add_argument("--profile", choices=tuple(PROFILES), default="baseline")
    cli.add_argument("--seed", type=int, default=DEFAULT_SEED)
    cli.add_argument("--samples", type=int, default=40, help="per API scenario")
    cli.add_argument("--browser-samples", type=int, default=10, help="per browser cell")
    cli.add_argument(
        "--quick",
        action="store_true",
        help="one operation per concurrency scenario (smoke only)",
    )
    cli.add_argument(
        "--merge-rows",
        type=int,
        default=concurrency.IMPORT_ROWS,
        help="rows in the merge import file, half of them duplicates",
    )
    cli.add_argument("--output", type=Path, default=Path("benchmark-results/run.json"))
    cli.add_argument(
        "--app-root",
        type=Path,
        default=ROOT,
        help="checkout whose server and frontend are measured",
    )
    cli.add_argument("--no-build", action="store_true", help="reuse dist/")
    return cli


def _compare(paths: list[str]) -> int:
    if len(paths) != 2:
        print("usage: compare BASE.json HEAD.json", file=sys.stderr)
        return 2
    base, head = (json.loads(Path(p).read_text()) for p in paths)
    try:
        print(compare(base, head), end="")
    except Incomparable as exc:
        print(f"Refusing to compare. {exc}", file=sys.stderr)
        return 2
    return 0


def _interrupt(_signum, _frame):
    raise KeyboardInterrupt


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["compare"]:
        return _compare(argv[1:])
    args = parser().parse_args(argv)
    if args.list:
        special = Dataset(PROFILES["small"]).special
        print("\n".join(scenario_names(special)))
        return 0
    if args.samples < 1 or args.browser_samples < 1:
        parser().error("sample counts must be positive")
    if not 1 <= args.merge_rows <= concurrency.IMPORT_ROWS:
        parser().error(f"--merge-rows must be 1 to {concurrency.IMPORT_ROWS}")
    # Termination must unwind, so the container and server are removed.
    signal.signal(signal.SIGTERM, _interrupt)
    with machine_lock():
        return run(args)
