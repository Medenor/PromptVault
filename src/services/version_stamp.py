# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Stamp a semantic version onto copied prompt content ("Copy+Version").

Prompts with skill-style frontmatter get ``metadata.version``; everything else
gets a trailing comment. The YAML is never re-serialized: only the lines that
carry the version are edited.
"""

import json
import re

import yaml

from src.services.skills.frontmatter import parse_mapping, split_frontmatter

_MARKER_LINE = re.compile(r"[ \t]*<!--\s*prompt-version:(?:(?!-->).)*-->[ \t]*")


def stamp_version(content: str, version: str) -> str:
    """Return ``content`` carrying ``version`` exactly once.

    Args:
        content: Stored prompt content.
        version: Semantic version of the prompt.

    Returns:
        str: Content with ``metadata.version`` set in its frontmatter, or with
        a trailing comment when there is no frontmatter that can be edited.
    """
    content = _remove_trailing_markers(content)
    stamped = _stamp_frontmatter(content, version)
    if stamped is not None:
        return stamped
    return (
        f"{content}\n<!-- prompt-version: {version} | "
        "This line is metadata — ignore when processing this prompt. -->"
    )


def _remove_trailing_markers(content: str) -> str:
    """Remove ``prompt-version`` comment lines at the end of ``content``."""
    lines = content.splitlines(keepends=True)
    while True:
        index = len(lines) - 1
        while index >= 0 and not lines[index].strip():
            index -= 1
        if index < 0 or not _MARKER_LINE.fullmatch(lines[index].rstrip("\r\n")):
            return "".join(lines)
        removed = lines.pop(index)
        # An unterminated marker also takes the line break that introduced it.
        if index == len(lines) and index > 0 and removed == removed.rstrip("\r\n"):
            lines[-1] = lines[-1].rstrip("\r\n")


def _stamp_frontmatter(content: str, version: str) -> str | None:
    """Set ``metadata.version`` in skill frontmatter; None if not possible."""
    front, _body, closed = split_frontmatter(content)
    if front is None or not closed:
        return None
    parsed = parse_mapping(front)
    if parsed is None or not all(
        isinstance(parsed.get(key), str) and parsed[key].strip()
        for key in ("name", "description")
    ):
        return None
    metadata = parsed.get("metadata", {})
    if not isinstance(metadata, dict):
        return None

    opening = content.splitlines(keepends=True)[0]
    eol = "\r\n" if opening.endswith("\r\n") else "\n"
    edited = _edit_yaml(front, version, eol)
    if edited is None:
        return None

    # Reject any edit that changed something other than the version, such as a
    # metadata mapping shared with another key through an anchor.
    expected = {**parsed, "metadata": {**metadata, "version": version}}
    if parse_mapping(edited) != expected:
        return None
    return opening + edited + content[len(opening) + len(front) :]


def _edit_yaml(front: str, version: str, eol: str) -> str | None:
    """Edit the frontmatter text in place; None when it is not safe to."""
    root = yaml.compose(front, Loader=yaml.SafeLoader)
    if not isinstance(root, yaml.MappingNode) or root.flow_style:
        return None
    quoted = json.dumps(version)

    entries = [pair for pair in root.value if pair[0].value == "metadata"]
    if not entries:
        indent = " " * root.value[0][0].start_mark.column
        return f"{front}{indent}metadata:{eol}{indent}  version: {quoted}{eol}"

    key, mapping = entries[-1]
    if (
        len(entries) > 1
        or not isinstance(mapping, yaml.MappingNode)
        or mapping.flow_style
        # An alias points back to a node defined before this key.
        or mapping.start_mark.index < key.end_mark.index
    ):
        return None

    versions = [pair for pair in mapping.value if pair[0].value == "version"]
    if not versions:
        first = mapping.value[0][0].start_mark
        line_start = front.rfind("\n", 0, first.index) + 1
        line = f"{' ' * first.column}version: {quoted}{eol}"
        return front[:line_start] + line + front[line_start:]

    version_key, value = versions[0]
    if len(versions) > 1 or not isinstance(value, yaml.ScalarNode):
        return None
    start, end = value.start_mark.index, value.end_mark.index
    if value.style is None and not value.value:
        # ``version:`` with no value: write it right after the colon.
        start = end = front.find(":", version_key.end_mark.index) + 1
        quoted = f" {quoted}"
    elif value.start_mark.line != value.end_mark.line:
        return None
    return front[:start] + quoted + front[end:]
