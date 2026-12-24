# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""The library list and search pages (#357).

A page is serialized from preloaded relations and grants. These tests pin that
it says exactly what the per-row serialization says, in a number of queries
that does not depend on the page size, and that ``view=list`` only removes
fields.
"""

from contextlib import contextmanager
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.orm import sessionmaker

from src.config.auth_config import auth_settings
from src.db.models import (
    Category,
    Prompt,
    PromptShare,
    SkillPackage,
    Tag,
    User,
)
from src.db.session import get_db
from src.web.app import app
from src.web.dependencies.auth import get_optional_api_user
from src.web.routers import prompts_search_router, prompts_shared
from src.web.routers.prompts_shared import LIST_VIEW_BODY_LIMIT, _prompt_to_dict

# title -> (owner, legacy_public, grants)
CASES = {
    "own": ("viewer", False, {}),
    "own shared out": ("viewer", False, {"other": "read"}),
    "read grant": ("other", False, {"viewer": "read"}),
    "edit grant": ("other", False, {"viewer": "edit"}),
    "legacy public": ("other", True, {}),
    "legacy public with edit": ("other", True, {"viewer": "edit"}),
    "private": ("other", False, {}),
    "private shared elsewhere": ("other", False, {"admin": "read"}),
}

# title -> (permission, shared); None = the page must not list it
EXPECTED = {
    "viewer": {
        "own": ("owner", False),
        "own shared out": ("owner", False),
        "read grant": ("read", True),
        "edit grant": ("edit", True),
        "legacy public": ("read", False),
        "legacy public with edit": ("edit", True),
        "private": None,
        "private shared elsewhere": None,
    },
    "admin": {
        **dict.fromkeys(CASES, ("owner", False)),
        "private shared elsewhere": ("owner", True),
    },
    "auth disabled": dict.fromkeys(CASES, (None, False)),
    "signed out": dict.fromkeys(CASES),
}


@pytest.fixture
def library(fts_dialect_matrix):
    """A client over one database, its users, and a way to add items."""
    session = fts_dialect_matrix
    engine = session.get_bind()
    users = {
        name: User(
            username=f"{name}-357",
            email=f"{name}-357@example.com",
            password_hash="x",
            role="admin" if name == "admin" else "editor",
            display_name=name.title() if name == "other" else None,
        )
        for name in ("viewer", "other", "admin")
    }
    session.add_all(users.values())
    session.commit()

    factory = sessionmaker(bind=engine)

    def db():
        request_session = factory()
        try:
            yield request_session
        finally:
            request_session.close()

    overrides = dict(app.dependency_overrides)
    app.dependency_overrides[get_db] = db
    client = TestClient(app)
    try:
        yield Library(client, session, factory, users)
    finally:
        client.close()
        app.dependency_overrides = overrides


def set_auth(monkeypatch, enabled):
    """The settings object is frozen, so swap it where the pages read it."""
    settings = auth_settings.model_copy(update={"auth_enabled": enabled})
    for module in (prompts_shared, prompts_search_router):
        monkeypatch.setattr(module, "auth_settings", settings)


class Library:
    """Test data and requests for one database."""

    def __init__(self, client, session, factory, users):
        self.client = client
        self.session = session
        self.factory = factory
        self.users = users
        self.ids = {name: user.id for name, user in users.items()}
        self.added = 0

    def add(
        self,
        title,
        owner="viewer",
        *,
        legacy_public=False,
        grants=None,
        skill=False,
        body="needle body",
        note="a note",
    ):
        """Add one item with its own category and two tags."""
        self.added += 1
        item = Prompt(
            title=title,
            prompt=body,
            note=note,
            user_id=self.ids[owner],
            legacy_public=legacy_public,
            item_type="skill" if skill else "prompt",
            category=Category(name=f"category {self.added}", color="#112233"),
            tags=[
                Tag(name=f"tag {self.added}a", color="#445566"),
                Tag(name=f"tag {self.added}b"),
            ],
        )
        if skill:
            item.skill_package = SkillPackage(
                skill_identifier=f"skill-{self.added}",
                description="does things",
                total_bytes=10,
                file_count=1,
                format_warnings=["name_mismatch"],
                source_archive_name="skill.zip",
                files_updated_at=datetime.now(UTC),
            )
        self.session.add(item)
        self.session.flush()
        for grantee, permission in (grants or {}).items():
            self.session.add(
                PromptShare(
                    prompt_id=item.id,
                    grantee_user_id=self.ids[grantee],
                    permission=permission,
                )
            )
        self.session.commit()
        return item.id

    def viewer(self, name):
        """Act as ``name``, 'auth disabled' or 'signed out' from now on."""
        user = None
        if name in self.ids:
            with self.factory() as session:
                user = session.get(User, self.ids[name])
                session.expunge(user)
        app.dependency_overrides[get_optional_api_user] = lambda: user
        return user

    def get(self, path, **params):
        response = self.client.get(path, params={"limit": 100, **params})
        assert response.status_code == 200, response.text
        return response.json()

    @contextmanager
    def statements(self):
        """Collect the SQL statements run while the block executes."""
        seen: list[str] = []

        def record(_conn, _cursor, statement, *_args):
            seen.append(statement)

        engine = self.session.get_bind()
        event.listen(engine, "before_cursor_execute", record)
        try:
            yield seen
        finally:
            event.remove(engine, "before_cursor_execute", record)


def _unordered_tags(item):
    """Tag order was never specified by the API."""
    return {**item, "tags": sorted(item["tags"])}


PAGES = [
    ("/api/prompts", {}),
    ("/api/prompts/search", {"search": "needle"}),
    ("/api/prompts/search", {"search": "need", "partial": "true"}),
    ("/api/prompts/search", {"search": "needle", "sort": "title"}),
]


@pytest.mark.parametrize("who", list(EXPECTED))
@pytest.mark.parametrize(("path", "params"), PAGES)
def test_page_matches_per_row_serialization(library, monkeypatch, who, path, params):
    set_auth(monkeypatch, who != "auth disabled")
    ids = {}
    for title, (owner, legacy_public, grants) in CASES.items():
        ids[title] = library.add(
            title, owner, legacy_public=legacy_public, grants=grants
        )
        ids[f"skill {title}"] = library.add(
            f"skill {title}",
            owner,
            legacy_public=legacy_public,
            grants=grants,
            skill=True,
        )
    user = library.viewer(who)

    page = library.get(path, **params)["prompts"]

    listed = {item["title"] for item in page.values()}
    expected = {title for title, result in EXPECTED[who].items() if result}
    assert listed == expected | {f"skill {title}" for title in expected}
    for key, item in page.items():
        permission, shared = EXPECTED[who][item["title"].removeprefix("skill ")]
        assert (item["permission"], item["shared"]) == (permission, shared), item
        with library.factory() as session:
            row = _prompt_to_dict(
                session.get(Prompt, int(key)), viewer=user, session=session
            )
        item.pop("match_context", None)
        assert _unordered_tags(item) == _unordered_tags(row)


@pytest.mark.parametrize("who", ["viewer", "admin", "auth disabled"])
@pytest.mark.parametrize(("path", "params"), PAGES)
def test_query_count_does_not_depend_on_page_size(
    library, monkeypatch, who, path, params
):
    set_auth(monkeypatch, who != "auth disabled")
    library.viewer(who)

    def add_batch():
        # Each kind of row that needs a relation or a grant lookup.
        for _ in range(4):
            library.add(f"own {library.added}")
            library.add(f"granted {library.added}", "other", grants={"viewer": "read"})
            library.add(f"public {library.added}", "other", legacy_public=True)
            library.add(f"skill {library.added}", skill=True)

    def measure():
        with library.statements() as seen:
            page = library.get(path, **params)
        return len(page["prompts"]), len(seen)

    add_batch()
    small_rows, small_queries = measure()
    add_batch()
    add_batch()
    large_rows, large_queries = measure()

    assert large_rows == 3 * small_rows
    assert large_queries == small_queries
    assert large_queries <= 14


@pytest.mark.parametrize(("path", "params"), PAGES)
def test_list_view_only_removes_note_and_long_text(library, monkeypatch, path, params):
    set_auth(monkeypatch, True)
    short = "needle " + "é" * (LIST_VIEW_BODY_LIMIT - 7)
    library.add("short", body=short)
    library.add("long", body=short + "x")
    library.add("skill", skill=True)
    library.viewer("viewer")

    full = library.get(path, **params)
    light = library.get(path, view="list", **params)

    assert {k: v for k, v in light.items() if k != "prompts"} == {
        k: v for k, v in full.items() if k != "prompts"
    }
    removed = {
        item["title"]: set(item) - set(light["prompts"][key])
        for key, item in full["prompts"].items()
    }
    assert removed == {"short": {"note"}, "long": {"note", "prompt"}, "skill": set()}
    for key, item in light["prompts"].items():
        assert item == {name: full["prompts"][key][name] for name in item}
    assert full == library.get(path, view="full", **params)


@pytest.mark.parametrize(("path", "params"), PAGES[:2])
def test_unknown_view_is_rejected(library, path, params):
    library.viewer("viewer")

    response = library.client.get(path, params={**params, "view": "tiny"})

    assert response.status_code == 422
