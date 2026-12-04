# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Unit tests for the app shell context helper in ``src/web/routers/pages.py``."""

from types import SimpleNamespace

import pytest

from src.web.routers import pages
from src.web.routers.pages import shell_context

EXPECTED_KEYS = {"view", "section", "item", "is_admin_page", "auth_enabled"}


@pytest.fixture
def auth_enabled(monkeypatch: pytest.MonkeyPatch):
    """Return a setter that swaps the pages module's (frozen) auth settings."""

    def _set(value: bool) -> None:
        monkeypatch.setattr(pages, "auth_settings", SimpleNamespace(auth_enabled=value))

    return _set


def test_defaults_describe_a_page_outside_the_shell_groups(auth_enabled):
    auth_enabled(True)
    assert shell_context() == {
        "view": None,
        "section": None,
        "item": None,
        "is_admin_page": False,
        "auth_enabled": True,
    }


@pytest.mark.parametrize("view", ["library", "favorites", "shared", "skills"])
def test_library_view_is_passed_through(view, auth_enabled):
    auth_enabled(True)
    context = shell_context(view=view)
    assert context["view"] == view
    assert context["section"] is None
    assert context["item"] is None
    assert context["is_admin_page"] is False


def test_settings_page_sets_section_and_item(auth_enabled):
    auth_enabled(True)
    context = shell_context(section="settings", item="backups")
    assert context["view"] is None
    assert context["section"] == "settings"
    assert context["item"] == "backups"
    assert context["is_admin_page"] is False


def test_admin_page_sets_section_item_and_flag(auth_enabled):
    auth_enabled(True)
    context = shell_context(section="admin", item="admin-users", is_admin_page=True)
    assert context["section"] == "admin"
    assert context["item"] == "admin-users"
    assert context["is_admin_page"] is True


def test_all_arguments_together(auth_enabled):
    auth_enabled(True)
    assert shell_context(
        view="library", section="settings", item="profile", is_admin_page=True
    ) == {
        "view": "library",
        "section": "settings",
        "item": "profile",
        "is_admin_page": True,
        "auth_enabled": True,
    }


@pytest.mark.parametrize("enabled", [True, False])
def test_auth_enabled_follows_the_setting(enabled, auth_enabled):
    auth_enabled(enabled)
    assert shell_context()["auth_enabled"] is enabled


def test_context_contains_exactly_the_documented_keys(auth_enabled):
    auth_enabled(False)
    assert set(shell_context(view="skills")) == EXPECTED_KEYS


def test_arguments_are_keyword_only():
    with pytest.raises(TypeError):
        shell_context("library")  # type: ignore[misc]
