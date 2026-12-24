# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Sequential latency of one request at a time."""

from dataclasses import dataclass
from time import perf_counter
from urllib.parse import urlencode

import httpx

from . import textgen
from .metrics import percentile, timing
from .sampler import RssSampler

WARMUP = 5
_COUNTERS = ("queries", "sql-ms", "orm", "rows", "app-ms")


@dataclass(frozen=True)
class ApiScenario:
    name: str
    role: str
    path: str
    #: An endpoint an older checkout may not serve; it is skipped there.
    optional: bool = False

    @property
    def key(self) -> str:
        return f"api.{self.name}.{self.role}"


def _search(term: str, **params: str) -> str:
    return "/api/prompts/search?" + urlencode({"search": term, **params})


def scenarios(special: dict) -> list[ApiScenario]:
    """Every API scenario for a seeded dataset."""
    both = {
        "library_page1": "/api/prompts",
        "library_page1_list_view": "/api/prompts?view=list",
        "library_page2": "/api/prompts?page=2",
        "library_sort_title": "/api/prompts?sort=title",
        "library_sort_created": "/api/prompts?sort=created",
        "search_broad_ranked": _search(textgen.BROAD_TERM),
        "search_broad_updated": _search(textgen.BROAD_TERM, sort="updated"),
        "search_broad_partial": _search(textgen.BROAD_PARTIAL, partial="true"),
        "search_broad_case": _search(textgen.BROAD_CASED, case_sensitive="true"),
        "search_broad_page2": _search(textgen.BROAD_TERM, page="2"),
        "search_broad_list_view": _search(textgen.BROAD_TERM, view="list"),
        "search_rare": _search(textgen.RARE_TERM),
    }
    result = [
        ApiScenario(name, role, path)
        for name, path in both.items()
        for role in ("admin", "user")
    ]
    long = special["long_prompt"]
    base = f"/api/prompts/{long['id']}/versions"
    large = special["large_skill"]
    owner_only = {
        "history_first_page": base,
        "history_last_page": f"{base}?page={(long['versions'] + 19) // 20}",
        "version_one": f"{base}/{long['middle_version']}",
        "version_compare": f"{base}/compare?"
        + urlencode({"v1": long["first_version"], "v2": long["last_version"]}),
        "version_compare_neighbour": f"{base}/compare?"
        + urlencode(
            {"v1": long["before_middle_version"], "v2": long["middle_version"]}
        ),
        "skill_detail_large": f"/api/skills/{large['id']}",
        "skill_detail_long_md": f"/api/skills/{special['long_skill']['id']}",
        "skill_file": f"/api/skills/{large['id']}/files/content?"
        + urlencode({"path": large["file_path"]}),
    }
    long_skill = f"/api/skills/{special['long_skill']['id']}"
    # What the reading pane requests for a skill (#360).
    pane = {
        "skill_instructions_large": f"/api/skills/{large['id']}/instructions",
        "skill_instructions_long_md": f"{long_skill}/instructions",
        "skill_files_large": f"/api/skills/{large['id']}/files",
        "skill_md_long": f"{long_skill}/skill-md",
    }
    return (
        result
        + [ApiScenario(n, "user", p) for n, p in owner_only.items()]
        + [ApiScenario(n, "user", p, optional=True) for n, p in pane.items()]
    )


def served(server, scenario: ApiScenario) -> bool:
    """False when the measured checkout has no such optional endpoint."""
    if not scenario.optional:
        return True
    with httpx.Client(base_url=server.url, timeout=300) as client:
        response = client.get(scenario.path, headers=server.headers(scenario.role))
    return response.status_code != 404


def measure(client: httpx.Client, headers: dict, path: str) -> dict:
    """One timed request with its server counters."""
    started = perf_counter()
    with client.stream("GET", path, headers=headers) as response:
        content = response.read()
        wire = response.num_bytes_downloaded
    elapsed = (perf_counter() - started) * 1000
    response.raise_for_status()
    sample = {"ms": elapsed, "bytes": len(content), "wire_bytes": wire}
    for name in _COUNTERS:
        sample[name.replace("-", "_")] = float(response.headers[f"x-bench-{name}"])
    if path.startswith(("/api/prompts/search", "/api/prompts?")) or path == (
        "/api/prompts"
    ):
        sample["result_total"] = response.json()["total_count"]
    return sample


def summarize(samples: list[dict]) -> dict:
    """Latency percentiles plus the median of every other value."""
    result = {"n": len(samples), **timing([s["ms"] for s in samples])}
    for key in samples[0]:
        if key != "ms":
            median = percentile([s[key] for s in samples], 0.5)
            result[key] = round(median, 2)
    return result


def run(server, scenario: ApiScenario, samples: int) -> dict:
    """Warm up, then time ``samples`` sequential requests."""
    headers = server.headers(scenario.role)
    with httpx.Client(base_url=server.url, timeout=300) as client:
        for _ in range(WARMUP):
            measure(client, headers, scenario.path)
        with RssSampler(server.pid) as sampler:
            taken = [measure(client, headers, scenario.path) for _ in range(samples)]
    metrics = summarize(taken)
    if sampler.samples:
        metrics["peak_rss_mb"] = sampler.peak_mb()
    return metrics
