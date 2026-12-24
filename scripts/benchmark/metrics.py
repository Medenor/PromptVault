# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Pure statistics: percentiles, request summaries and open-loop accounting."""

import math
from collections.abc import Sequence
from dataclasses import dataclass


def percentile(values: Sequence[float], fraction: float) -> float:
    """Nearest-rank percentile (always an observed value).

    Raises:
        ValueError: ``values`` is empty or ``fraction`` is outside (0, 1].
    """
    if not values or not 0 < fraction <= 1:
        raise ValueError("percentile needs values and a fraction in (0, 1]")
    ordered = sorted(values)
    return ordered[math.ceil(fraction * len(ordered) - 1e-9) - 1]


def timing(values: Sequence[float], prefix: str = "") -> dict[str, float]:
    """``p50_ms``, ``p95_ms`` and ``max_ms`` of millisecond samples."""
    return {
        f"{prefix}p50_ms": round(percentile(values, 0.5), 2),
        f"{prefix}p95_ms": round(percentile(values, 0.95), 2),
        f"{prefix}max_ms": round(max(values), 2),
    }


@dataclass(frozen=True)
class Probe:
    """One probe request of an open-loop run, in seconds on one clock."""

    intended: float
    finished: float
    ok: bool

    @property
    def latency_ms(self) -> float:
        """Time since the request was due, so waiting to be sent counts."""
        return (self.finished - self.intended) * 1000


def overlapping(
    probes: Sequence[Probe], windows: Sequence[tuple[float, float]]
) -> list[Probe]:
    """Probes that were due or in flight while an operation ran."""
    return [
        probe
        for probe in probes
        if any(
            probe.intended <= end and probe.finished >= start for start, end in windows
        )
    ]


def summarize_probes(probes: Sequence[Probe]) -> dict[str, float]:
    """Latency of successful probes plus the number of failures."""
    good = [probe.latency_ms for probe in probes if probe.ok]
    result: dict[str, float] = {
        "probes": len(probes),
        "failures": len(probes) - len(good),
    }
    if good:
        result.update(timing(good, "probe_"))
    return result
