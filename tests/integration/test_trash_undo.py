# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

from types import SimpleNamespace

import pytest
from fastapi import Request, Response
from fastapi.testclient import TestClient

from src.config.auth_config import auth_settings
from src.db.models import TrashAuditEvent, TrashOperation
from src.db.session import get_db_session
from src.web.dependencies.trash_session import COOKIE_NAME, issue_trash_binding

UNDO = "X-Undo-Operation-Id"


def _undo(client, operation_id, headers=None):
    return client.post(
        "/api/trash/undo", json={"operation_id": operation_id}, headers=headers
    )


def test_skill_undo_preserves_files_and_rejects_another_actor(
    skill_api, skill_owner, skill_other, skill_zip_valid_wrapped
):
    client = skill_api.client
    skill = skill_api.import_zip(skill_zip_valid_wrapped, skill_owner).json()["skill"]
    path = f"/api/skills/{skill['id']}"
    before = client.get(path + "/download", headers=skill_owner)
    removed = client.delete(path, headers=skill_owner)
    assert removed.status_code == 204
    assert not removed.content
    operation_id = removed.headers[UNDO]
    assert client.get(path + "/download", headers=skill_owner).status_code == 404
    assert _undo(client, operation_id, skill_other).status_code == 404
    assert _undo(client, operation_id, skill_owner).json()["restored_ids"] == [
        skill["id"]
    ]
    assert client.get(path + "/download", headers=skill_owner).content == before.content
    assert _undo(client, operation_id, skill_owner).status_code == 409
    with get_db_session() as session:
        events = session.query(TrashAuditEvent).all()
        actions = sorted(event.payload["action"] for event in events)
        assert actions == ["skill.delete", "skill.undo"]
        assert all(event.published_at is not None for event in events)


def test_bulk_undo_is_atomic_for_mixed_selection(skill_api, skill_admin):
    client = skill_api.client
    skill_id = skill_api.seed_skill("skill-admin-id")
    prompt_id = client.post(
        "/api/prompts", headers=skill_admin, data={"title": "Prompt", "prompt": "body"}
    ).json()["prompt_id"]
    ids = [prompt_id, skill_id]
    invalid = client.request(
        "DELETE",
        "/api/prompts/bulk",
        json={"prompt_ids": [*ids, 99999]},
        headers=skill_admin,
    )
    assert invalid.status_code == 422
    assert invalid.json()["invalid_ids"] == [99999]
    assert client.get("/api/trash", headers=skill_admin).json()["total"] == 0
    removed = client.request(
        "DELETE", "/api/prompts/bulk", json={"prompt_ids": ids}, headers=skill_admin
    )
    assert removed.status_code == 200
    operation_id = removed.json()["operation_id"]
    assert removed.headers[UNDO] == operation_id
    assert set(_undo(client, operation_id, skill_admin).json()["restored_ids"]) == set(
        ids
    )
    removed_again = client.request(
        "DELETE", "/api/prompts/bulk", json={"prompt_ids": ids}, headers=skill_admin
    )
    operation_id = removed_again.json()["operation_id"]
    assert (
        client.post(f"/api/trash/{prompt_id}/restore", headers=skill_admin).status_code
        == 200
    )
    assert _undo(client, operation_id, skill_admin).status_code == 409
    assert client.get(f"/api/skills/{skill_id}", headers=skill_admin).status_code == 404


def test_anonymous_undo_is_bound_to_the_issuing_browser(skill_api, monkeypatch):
    original = auth_settings.auth_enabled
    object.__setattr__(auth_settings, "auth_enabled", False)
    monkeypatch.setattr(
        "src.web.dependencies.trash_session.auth_settings", auth_settings
    )
    try:
        _assert_anonymous_binding(skill_api)
    finally:
        object.__setattr__(auth_settings, "auth_enabled", original)


def _assert_anonymous_binding(skill_api):
    with (
        TestClient(skill_api.client.app, base_url="https://testserver") as issuer,
        TestClient(skill_api.client.app, base_url="https://testserver") as other,
    ):
        created = issuer.post(
            "/api/prompts", data={"title": "Example", "prompt": "text"}
        )
        item_id = created.json()["prompt_id"]
        removed = issuer.request(
            "DELETE", "/api/prompts/bulk", json={"prompt_ids": [item_id]}
        )
        assert removed.status_code == 200
        cookie = removed.headers["set-cookie"]
        assert all(
            part in cookie
            for part in (f"{COOKIE_NAME}=", "HttpOnly", "SameSite=lax", "Secure")
        )
        operation_id = removed.headers[UNDO]
        assert other.get("/api/trash").json()["total"] == 1
        assert _undo(other, operation_id).status_code == 404
        with get_db_session() as session:
            operation = session.get(TrashOperation, operation_id)
            assert operation.actor_user_id is None
            assert operation.session_binding_digest != issuer.cookies[COOKIE_NAME]
        assert _undo(issuer, operation_id).json()["restored_ids"] == [item_id]


@pytest.mark.parametrize(
    ("headers", "secure"),
    [({}, False), ({"x-forwarded-proto": "https, http"}, True)],
)
def test_anonymous_cookie_is_secure_behind_a_tls_proxy(monkeypatch, headers, secure):
    monkeypatch.setattr(
        "src.web.dependencies.trash_session.auth_settings",
        SimpleNamespace(auth_enabled=False),
    )
    request = Request(
        {
            "type": "http",
            "scheme": "http",
            "server": ("testserver", 80),
            "path": "/",
            "query_string": b"",
            "headers": [(k.encode(), v.encode()) for k, v in headers.items()],
        }
    )
    response = Response()
    assert issue_trash_binding(request, response)
    assert ("Secure" in response.headers["set-cookie"]) is secure
