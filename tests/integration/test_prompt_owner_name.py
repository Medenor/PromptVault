# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this file,
# You can obtain one at https://mozilla.org/MPL/2.0/.

"""``owner_name`` on the single-prompt response (014-library-reading-pane, R11)."""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from src.db import session as session_module
from src.db.models import Prompt
from src.db.models.user import User
from src.db.repositories.sharing_repository import SharingRepository
from src.web.routers import prompts_crud_router

OWNER = "owner-name-owner-id"
GRANTEE = "owner-name-grantee-id"


@pytest.fixture
def people(skill_api):
    owner = skill_api.make_user(OWNER, "owner_username")
    grantee = skill_api.make_user(GRANTEE, "grantee_username")
    session = session_module.SessionLocal()
    try:
        prompt = Prompt(
            title="Shared prompt",
            prompt="Body",
            item_type="prompt",
            user_id=OWNER,
            legacy_public=False,
            favorite=False,
        )
        session.add(prompt)
        session.flush()
        SharingRepository(session).upsert(prompt.id, GRANTEE, "read", OWNER)
        session.commit()
        prompt_id = prompt.id
    finally:
        session.close()
    return SimpleNamespace(prompt_id=prompt_id, owner=owner, grantee=grantee)


def _set_display_name(name: str) -> None:
    session = session_module.SessionLocal()
    try:
        session.get(User, OWNER).display_name = name
        session.commit()
    finally:
        session.close()


@pytest.mark.parametrize("viewer", ["owner", "grantee"])
def test_username_when_there_is_no_display_name(viewer, skill_api, people):
    response = skill_api.client.get(
        f"/api/prompts/{people.prompt_id}", headers=getattr(people, viewer)
    )
    assert response.status_code == 200
    assert response.json()["owner_name"] == "owner_username"


@pytest.mark.parametrize("viewer", ["owner", "grantee"])
def test_display_name_wins(viewer, skill_api, people):
    _set_display_name("Ada Lovelace")
    response = skill_api.client.get(
        f"/api/prompts/{people.prompt_id}", headers=getattr(people, viewer)
    )
    assert response.json()["owner_name"] == "Ada Lovelace"


@pytest.mark.parametrize("signed_in", [True, False], ids=["stranger", "signed-out"])
def test_no_owner_and_no_prompt_without_read_access(signed_in, skill_api, people):
    headers = (
        skill_api.make_user("owner-name-stranger-id", "stranger") if signed_in else {}
    )
    skill_api.client.cookies.clear()
    response = skill_api.client.get(f"/api/prompts/{people.prompt_id}", headers=headers)
    assert response.status_code == 404
    assert "owner_username" not in response.text
    assert "Shared prompt" not in response.text


def test_list_payloads_do_not_carry_the_owner(skill_api, people):
    response = skill_api.client.get("/api/prompts", headers=people.owner)
    items = response.json()["prompts"].values()
    assert items
    assert all("owner_name" not in item for item in items)


def test_anonymous_mode_has_no_owner(skill_api, people, monkeypatch):
    monkeypatch.setattr(
        prompts_crud_router, "auth_settings", SimpleNamespace(auth_enabled=False)
    )
    response = skill_api.client.get(f"/api/prompts/{people.prompt_id}")
    assert response.status_code == 200
    assert "owner_name" not in response.json()
