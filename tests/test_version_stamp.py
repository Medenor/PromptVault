# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Unit tests for the "Copy+Version" content stamping."""

import pytest

from src.services.version_stamp import stamp_version

HEAD = "---\nname: marcus\ndescription: >\n  Folded\n  text.  # not a comment\n"
BODY = "---\n\n# Title\n\nHello {{who}}\n"
COMMENT = (
    "<!-- prompt-version: 1.1.4 | "
    "This line is metadata — ignore when processing this prompt. -->"
)
OLD_MARKER = "<!-- prompt-version: 1.0.0 | old -->"


@pytest.mark.parametrize(
    ("front", "expected"),
    [
        pytest.param("", 'metadata:\n  version: "1.1.4"\n', id="no-metadata"),
        pytest.param(
            "metadata:\n    # who\n    author: me\nlicense: MPL\n",
            'metadata:\n    # who\n    version: "1.1.4"\n    author: me\nlicense: MPL\n',
            id="no-version",
        ),
        pytest.param(
            "metadata:\n  version: 1.0.0  # keep\n  author: me\n",
            'metadata:\n  version: "1.1.4"  # keep\n  author: me\n',
            id="stale-version",
        ),
        pytest.param(
            "metadata:\n  version:\n  author: me\n",
            'metadata:\n  version: "1.1.4"\n  author: me\n',
            id="empty-version",
        ),
    ],
)
@pytest.mark.parametrize("eol", ["\n", "\r\n"], ids=["lf", "crlf"])
def test_frontmatter_is_stamped(front, expected, eol):
    content = (HEAD + front + BODY).replace("\n", eol)

    assert stamp_version(content, "1.1.4") == (HEAD + expected + BODY).replace(
        "\n", eol
    )


@pytest.mark.parametrize(
    "content",
    [
        pytest.param("Hello world", id="plain"),
        pytest.param("Hello world\r\nBye\r\n", id="plain-crlf"),
        pytest.param("---\n\nSome text\n\n---\nMore", id="horizontal-rule"),
        pytest.param("---\nname: a\ndescription: b\n", id="unclosed"),
        pytest.param("---\nname: [a\ndescription: b\n---\n", id="invalid-yaml"),
        pytest.param("---\nname: a\n---\n", id="no-description"),
        pytest.param("---\ndescription: b\n---\n", id="no-name"),
        pytest.param("---\n{name: a, description: b}\n---\n", id="flow-root"),
        *[
            pytest.param(f"---\nname: a\ndescription: b\n{extra}\n---\n", id=label)
            for label, extra in {
                "flow-metadata": "metadata: {author: me}",
                "scalar-metadata": "metadata: text",
                "null-metadata": "metadata:",
                "alias-metadata": "base: &m\n  a: 1\nmetadata: *m",
                "shared-metadata": "metadata: &m\n  a: 1\nother: *m",
                "block-version": "metadata:\n  version: |\n    1.0.0",
                "mapping-version": "metadata:\n  version:\n    major: 1",
                "duplicate-metadata": "metadata:\n  a: 1\nmetadata:\n  b: 2",
                "document-end": "...",
            }.items()
        ],
    ],
)
def test_falls_back_to_trailing_comment(content):
    assert stamp_version(content, "1.1.4") == f"{content}\n{COMMENT}"


@pytest.mark.parametrize(
    "suffix",
    [f"\n{OLD_MARKER}", f"\r\n{OLD_MARKER}", f"\n{OLD_MARKER}\n{OLD_MARKER}"],
)
def test_existing_marker_is_replaced_in_plain_prompt(suffix):
    assert stamp_version(f"Hello{suffix}", "1.1.4") == f"Hello\n{COMMENT}"


def test_existing_marker_is_removed_when_frontmatter_is_stamped():
    content = f"{HEAD}{BODY}{OLD_MARKER}\n"

    assert stamp_version(content, "1.1.4") == (
        f'{HEAD}metadata:\n  version: "1.1.4"\n{BODY}'
    )


def test_marker_quoted_inside_the_prompt_is_kept():
    content = f"Example:\n{OLD_MARKER}\nDone"

    assert stamp_version(content, "1.1.4") == f"{content}\n{COMMENT}"
