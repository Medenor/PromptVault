# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

from src.db.models import Prompt, PromptShare, TrashAuditEvent
from src.db.session import get_db_session
from src.web import app as web_app


def _import(client, headers, mode, title):
    return client.post(
        "/api/import",
        headers=headers,
        data={"mode": mode},
        files={
            "file": ("prompts.csv", f"title,prompt\n{title},new body\n", "text/csv")
        },
    )


def test_replace_moves_only_active_prompts_and_merge_ignores_trash(
    skill_api, skill_admin, skill_other, monkeypatch
):
    client = skill_api.client
    monkeypatch.setattr(
        web_app.backup_service, "create_backup", lambda *_: "test-backup"
    )
    skill_id = skill_api.seed_skill("skill-admin-id")
    old_id = client.post(
        "/api/prompts",
        headers=skill_admin,
        data={"title": "Already trashed", "prompt": "body"},
    ).json()["prompt_id"]
    old_operation = client.delete(
        f"/api/prompts/{old_id}", headers=skill_admin
    ).headers["X-Undo-Operation-Id"]
    displaced_id = client.post(
        "/api/prompts",
        headers=skill_admin,
        data={"title": "Displaced", "prompt": "body"},
    ).json()["prompt_id"]
    with get_db_session() as session:
        session.add(
            PromptShare(
                prompt_id=displaced_id,
                grantee_user_id="skill-other-id",
                permission="read",
            )
        )

    replaced = _import(client, skill_admin, "replace", "Replacement")
    assert replaced.status_code == 200, replaced.text
    assert client.get(f"/api/skills/{skill_id}", headers=skill_admin).status_code == 200
    with get_db_session() as session:
        assert session.get(Prompt, old_id).trash_operation_id == old_operation
        displaced = session.get(Prompt, displaced_id)
        assert displaced.trashed_at is not None
        assert len(displaced.versions) == 1
        assert len(displaced.shares) == 1
        assert not any(
            event.payload["action"].startswith("prompt.shares.destroyed")
            for event in session.query(TrashAuditEvent)
        )
    merged = _import(client, skill_admin, "merge", "Displaced")
    assert merged.status_code == 200, merged.text
    assert merged.json()["added_count"] == 1
    assert (
        client.post(
            f"/api/trash/{displaced_id}/restore", headers=skill_admin
        ).status_code
        == 200
    )
    with get_db_session() as session:
        versions = (
            session.query(Prompt).filter_by(title="Displaced", trashed_at=None).all()
        )
        assert len(versions) == 2
