# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

from datetime import UTC, datetime, timedelta

from src.db.models import Category, Prompt, PromptShare, Tag, TrashAuditEvent
from src.db.repositories.category_repository import CategoryRepository
from src.db.repositories.tag_repository import TagRepository
from src.db.session import get_db_session
from src.services.trash_service import TrashService


def test_trash_permissions_counts_and_stale_confirmation(
    skill_api, skill_owner, skill_other, skill_admin
):
    client = skill_api.client
    data = {"title": "Same title", "prompt": "original"}
    item_id = client.post("/api/prompts", data=data, headers=skill_owner).json()[
        "prompt_id"
    ]
    with get_db_session() as session:
        session.add(
            PromptShare(
                prompt_id=item_id, grantee_user_id="skill-other-id", permission="edit"
            )
        )
    assert (
        client.delete(f"/api/prompts/{item_id}", headers=skill_other).status_code == 403
    )
    first = client.delete(f"/api/prompts/{item_id}", headers=skill_owner).headers[
        "X-Undo-Operation-Id"
    ]
    with get_db_session() as session:
        session.get(Prompt, item_id).trashed_at = datetime.now(UTC) - timedelta(days=31)
    owner_items = client.get("/api/trash?limit=1", headers=skill_owner).json()
    assert owner_items["total"] == 1
    assert owner_items["items"][0]["version_count"] == 1
    assert owner_items["items"][0]["days_remaining"] == 0
    assert client.get("/api/trash", headers=skill_other).json()["items"] == []
    assert (
        client.get("/api/trash", headers=skill_admin).json()["items"]
        == owner_items["items"]
    )
    assert client.get("/api/trash?offset=1", headers=skill_owner).json()["items"] == []
    assert (
        client.post(f"/api/trash/{item_id}/restore", headers=skill_other).status_code
        == 404
    )
    new_id = client.post("/api/prompts", data=data, headers=skill_owner).json()[
        "prompt_id"
    ]
    assert new_id != item_id
    assert (
        client.post(f"/api/trash/{item_id}/restore", headers=skill_owner).status_code
        == 200
    )
    assert client.get(f"/api/prompts/{item_id}", headers=skill_other).status_code == 200
    second = client.delete(f"/api/prompts/{item_id}", headers=skill_owner).headers[
        "X-Undo-Operation-Id"
    ]
    for operation, status_code in [(first, 409), (second, 204)]:
        result = client.request(
            "DELETE",
            f"/api/trash/{item_id}",
            json={"operation_id": operation},
            headers=skill_owner,
        )
        assert result.status_code == status_code
    assert client.get(f"/api/prompts/{new_id}", headers=skill_owner).status_code == 200
    with get_db_session() as session:
        assert session.get(Prompt, item_id) is None
        actions = [event.payload["action"] for event in session.query(TrashAuditEvent)]
        assert actions.count("prompt.restore") == 1
        assert actions.count("prompt.delete") == 1
        assert actions.count("prompt.shares.destroyed_by_trash_delete") == 1


def test_restore_uses_taxonomy_remaining_after_merge_and_delete(db_dialect_matrix):
    session = db_dialect_matrix
    source = Tag(name="source")
    target = Tag(name="target")
    category = Category(name="retired")
    item = Prompt(title="Example", prompt="body", tags=[source], category=category)
    session.add_all([target, item])
    session.flush()
    item_id, source_id, target_id, category_id = (
        item.id,
        source.id,
        target.id,
        category.id,
    )
    session.commit()
    service = TrashService(session)
    service.move([item_id], None, None)
    session.commit()
    assert TagRepository(session).merge_tags(source_id, target_id)
    assert CategoryRepository(session).delete_if_unused(category_id)
    session.commit()
    service.restore(item_id, None)
    session.commit()
    assert item.category is None
    assert item.tags == [target]
