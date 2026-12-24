# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Cold and repeat browser timings, desktop and mobile, through Playwright."""

import json
import subprocess
from pathlib import Path

from . import textgen
from .dataset import PASSWORD, USER
from .metrics import percentile, timing
from .sampler import RssSampler

FLOWS = (
    "library",
    "search",
    "filters_ready",
    "history",
    "skill",
    "skill_long",
    "skill_copy",
    "skill_long_copy",
)
# Lighthouse's "slow 4G" throughput with a shorter round trip, and a 4x slower CPU.
MOBILE = {
    "device": "Pixel 7",
    "cpuSlowdown": 4,
    "network": {"latencyMs": 150, "downloadKbps": 1600, "uploadKbps": 750},
}
SCRIPT = Path(__file__).with_name("browser.mjs")


def cells() -> list[dict]:
    """Every measured combination."""
    return [
        {"flow": flow, "profile": profile, "mode": mode}
        for flow in FLOWS
        for profile in ("desktop", "mobile")
        for mode in ("cold", "repeat")
    ]


def key(cell: dict) -> str:
    return f"browser.{cell['flow']}.{cell['profile']}.{cell['mode']}"


def run(server, scratch: Path, special: dict, selected: list, samples: int):
    """Measure ``selected`` cells; returns ``(metrics by key, browser version)``."""
    config = {
        "baseUrl": server.url,
        "username": USER,
        "password": PASSWORD,
        "searchTerm": textgen.BROAD_TERM,
        "longPrompt": special["long_prompt"]["id"],
        "largeSkill": special["large_skill"]["id"],
        "longSkill": special["long_skill"]["id"],
        "samples": samples,
        "mobile": MOBILE,
        "cells": selected,
    }
    path = scratch / "browser-config.json"
    path.write_text(json.dumps(config))
    with RssSampler(server.pid) as sampler:
        completed = subprocess.run(
            ["node", str(SCRIPT), str(path)],
            stdout=subprocess.PIPE,
            text=True,
            check=True,
        )
    output = json.loads(completed.stdout)
    results = {}
    for cell in output["results"]:
        taken = cell["samples"]
        metrics = {"n": len(taken), **timing([s["ms"] for s in taken])}
        for name in ("bytes", "requests", "queries"):
            metrics[name] = percentile([s[name] for s in taken], 0.5)
        metrics["load1_before"] = round(cell["load1Before"], 1)
        metrics["load1_after"] = round(cell["load1After"], 1)
        results[key(cell)] = metrics
    return results, output["browser"], sampler.peak_mb()
