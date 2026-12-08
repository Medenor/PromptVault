# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

from src.db.models import Category, Prompt, PromptShare, Tag, User
from src.db.repositories.category_repository import CategoryRepository
from src.db.repositories.prompt_repository import PromptRepository
from src.db.repositories.sharing_repository import SharingRepository
from src.db.repositories.tag_repository import TagRepository
from src.db.repositories.version_repository import VersionRepository
from src.services.trash_service import TrashService


def test_trashed_items_are_filtered_before_search_and_counts(fts_dialect_matrix):
    session = fts_dialect_matrix
    owner = User(
        id="owner", username="owner", email="owner@example.com", password_hash="x"
    )
    reader = User(
        id="reader", username="reader", email="reader@example.com", password_hash="x"
    )
    category = Category(name="Editing")
    tag = Tag(name="writing")
    trashed = Prompt(
        title="quetzal quetzal",
        prompt="quetzal",
        favorite=True,
        user=owner,
        category=category,
        tags=[tag],
    )
    orphan = Prompt(title="quetzal orphan", prompt="quetzal", user=owner)
    active = Prompt(title="quetzal", prompt="active", favorite=True, user=owner)
    session.add_all([owner, reader, trashed, orphan, active])
    session.flush()
    session.add(
        PromptShare(prompt_id=trashed.id, grantee_user_id=reader.id, permission="read")
    )
    version_id = (
        VersionRepository(session)
        .append_main_version(trashed, author="owner", message="Initial")
        .version_id
    )
    ids = [trashed.id, orphan.id]
    session.commit()

    service = TrashService(session)
    service.move(ids, owner, None)
    session.commit()
    prompts = PromptRepository(session)
    for ranked in (True, False):
        hits = prompts.search_page("quetzal", limit=1, ranked=ranked)
        assert hits.total == 1
        assert [row.id for row, _ in hits.items] == [active.id]
    for case_sensitive in (True, False):
        hits = prompts.search_page("uetza", partial=True, case_sensitive=case_sensitive)
        assert [row.id for row, _ in hits.items] == [active.id]
        hits = prompts.search_page("quetzal", case_sensitive=case_sensitive)
        assert [row.id for row, _ in hits.items] == [active.id]
    assert prompts.get_by_id(trashed.id) is None
    assert [prompt.id for prompt in prompts.get_favorites()] == [active.id]
    assert prompts.get_visible(reader.id) == []
    assert (
        prompts.search_page(visible_to_user_id=reader.id, shared_only=True).total == 0
    )
    assert SharingRepository(session).list_for_grantee(reader.id) == []
    assert VersionRepository(session).get_by_version_id(version_id) is None
    assert CategoryRepository(session).get_orphan_prompt_ids() == [active.id]
    assert TagRepository(session).get_orphan_prompt_ids() == [active.id]
    assert TagRepository(session).count_usage(tag.id) == 0
    assert CategoryRepository(session).count_usage(category.id) == 0
    assert TagRepository(session).delete_if_unused(tag.id)
    assert CategoryRepository(session).delete_if_unused(category.id)
    session.commit()
    service.restore(trashed.id, owner)
    session.commit()
    assert prompts.get_visible(reader.id)[0].id == trashed.id
    assert prompts.get_by_id(trashed.id).category is None
    assert prompts.get_by_id(trashed.id).tags == []
    assert VersionRepository(session).get_by_version_id(version_id) is not None


def test_suggestions_and_version_links_hide_trashed_prompts(skill_api, skill_owner):
    client = skill_api.client
    result = client.post(
        "/api/prompts",
        headers=skill_owner,
        data={"title": "Writing", "prompt": "writing", "tags": "writing"},
    ).json()
    item_id = result["prompt_id"]
    path = f"/api/prompts/{item_id}"
    assert client.get(path + "/versions", headers=skill_owner).status_code == 200
    assert client.delete(path, headers=skill_owner).status_code == 200
    assert client.get(path + "/versions", headers=skill_owner).status_code == 404
    assert (
        client.post(
            "/api/tags/suggest", headers=skill_owner, json={"prompt_id": item_id}
        ).status_code
        == 404
    )
