# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""The sign-in return allow-list (014-library-reading-pane, FR-022a)."""

import json
from pathlib import Path

import pytest

from src.web.return_path import is_safe_return_path, return_path_or_root

CASES = json.loads(
    (Path(__file__).parent.parent / "fixtures" / "return_paths.json").read_text()
)


@pytest.mark.parametrize("path", CASES["valid"], ids=repr)
def test_library_paths_are_accepted(path):
    assert is_safe_return_path(path)
    assert return_path_or_root(path) == path


@pytest.mark.parametrize("path", CASES["invalid"], ids=repr)
def test_everything_else_falls_back_to_the_library(path):
    assert not is_safe_return_path(path)
    assert return_path_or_root(path) == "/"


def test_a_missing_value_falls_back_to_the_library():
    assert return_path_or_root(None) == "/"
