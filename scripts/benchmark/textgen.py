# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Synthetic text. Every word is invented filler; no real prompt content."""

import random

WORDS = (
    "review draft summary context outline budget report meeting garden ocean "
    "planet signal matrix vector branch module parser schema token buffer "
    "harbor meadow lantern compass ledger canvas orchard pebble quartz river "
    "summit timber voyage willow anchor beacon copper dahlia ember falcon "
    "granite hollow indigo juniper kettle lagoon marble nectar onyx prairie "
    "quiver russet saffron thistle umber velvet walnut yarrow zephyr analyse "
    "compare explain rewrite translate classify extract validate generate list "
    "format table bullet section paragraph example tone audience goal step"
).split()

# A broad term appears in most items, a rare one in a handful.
BROAD_TERM = "workflow"
BROAD_PARTIAL = "orkflo"
BROAD_CASED = "Workflow"
RARE_TERM = "zyxquartz"


def sentence(rng: random.Random) -> str:
    """One capitalised sentence of 6 to 16 words."""
    words = rng.choices(WORDS, k=rng.randint(6, 16))
    return " ".join(words).capitalize() + "."


def paragraphs(rng: random.Random, length: int) -> str:
    """Text of roughly ``length`` characters."""
    parts: list[str] = []
    size = 0
    while size < length:
        text = sentence(rng)
        parts.append(text)
        size += len(text) + 1
    lines = [" ".join(parts[i : i + 5]) for i in range(0, len(parts), 5)]
    return "\n\n".join(lines)[:length]


def title(rng: random.Random) -> str:
    """A short title."""
    return " ".join(rng.choices(WORDS, k=rng.randint(3, 7))).capitalize()


def body(rng: random.Random) -> str:
    """A prompt body with a long-tailed length (median about 1.2 KB)."""
    length = int(min(20_000, max(80, rng.lognormvariate(7.1, 0.9))))
    text = paragraphs(rng, length)
    draw = rng.random()
    if draw < 0.5:
        text += f"\n\nFollow the {BROAD_TERM} above."
    elif draw < 0.7:
        text += f"\n\n{BROAD_CASED} notes follow."
    return text
