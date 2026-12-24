# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""The split reads behind the reading pane (#360).

``/instructions``, ``/skill-md`` and ``/files`` serve the parts of the skill
detail separately, under the same access rules.
"""

import pytest

from src.services.skills.skill_service import INLINE_SKILL_MD_BYTES

PARTS = ("instructions", "skill-md", "files")
HEADER = "---\nname: parts\ndescription: d\n---\n# Title\n<script>alert(1)</script>\n"


def _import(skill_api, headers, make_skill_zip, skill_md: str) -> int:
    data = make_skill_zip([("SKILL.md", skill_md), ("notes/a.md", "a\n")])
    return skill_api.import_zip(data, headers).json()["skill"]["id"]


def _get(skill_api, headers, skill_id: int, part: str = ""):
    suffix = f"/{part}" if part else ""
    return skill_api.client.get(f"/api/skills/{skill_id}{suffix}", headers=headers)


@pytest.mark.parametrize("large", [False, True])
def test_the_parts_add_up_to_the_unchanged_detail(
    skill_api, skill_owner, make_skill_zip, large
):
    padding = "é" * (INLINE_SKILL_MD_BYTES // 2) if large else ""
    skill_md = HEADER + padding + "\n"
    skill_id = _import(skill_api, skill_owner, make_skill_zip, skill_md)

    detail = _get(skill_api, skill_owner, skill_id).json()
    light = _get(skill_api, skill_owner, skill_id, "instructions").json()
    raw = _get(skill_api, skill_owner, skill_id, "skill-md").json()
    files = _get(skill_api, skill_owner, skill_id, "files").json()

    assert detail["skill_md"] == skill_md
    assert raw == {"skill_md": skill_md}
    assert files == {"files": detail["files"]}
    assert "files" not in light
    assert light.pop("skill_md") == (None if large else skill_md)
    assert light == {
        key: value for key, value in detail.items() if key not in ("skill_md", "files")
    }
    assert "<script" not in light["instructions_html"]


@pytest.mark.parametrize("extra, inline", [(0, True), (1, False)])
def test_the_inline_limit_counts_utf8_bytes(
    skill_api, skill_owner, make_skill_zip, extra, inline
):
    room = INLINE_SKILL_MD_BYTES - len(HEADER.encode())
    skill_md = HEADER + "é" * (room // 2) + "x" * (room % 2 + extra)
    assert len(skill_md.encode()) == INLINE_SKILL_MD_BYTES + extra
    skill_id = _import(skill_api, skill_owner, make_skill_zip, skill_md)

    light = _get(skill_api, skill_owner, skill_id, "instructions").json()

    assert (light["skill_md"] == skill_md) is inline


@pytest.mark.parametrize("part", PARTS)
def test_owner_and_admin_read_and_nobody_else(
    skill_api, skill_owner, skill_admin, skill_other, make_skill_zip, part
):
    skill_id = _import(skill_api, skill_owner, make_skill_zip, HEADER)

    assert _get(skill_api, skill_owner, skill_id, part).status_code == 200
    admin = _get(skill_api, skill_admin, skill_id, part)
    assert admin.status_code == 200
    if part == "instructions":
        assert admin.json()["can_edit"] is False
    hidden = _get(skill_api, skill_other, skill_id, part)
    assert hidden.status_code == 404
    assert hidden.json()["detail"]["code"] == "SKILL_NOT_FOUND"


@pytest.mark.parametrize("part", PARTS)
def test_unknown_ids_and_prompt_ids(skill_api, skill_owner, part):
    assert _get(skill_api, skill_owner, 424242, part).status_code == 404
    prompt_id = skill_api.client.post(
        "/api/prompts", headers=skill_owner, data={"title": "p", "prompt": "b"}
    ).json()["prompt_id"]

    response = _get(skill_api, skill_owner, prompt_id, part)

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "ITEM_IS_PROMPT"


@pytest.mark.parametrize("part", PARTS)
def test_a_skill_in_trash_is_gone(skill_api, skill_owner, make_skill_zip, part):
    skill_id = _import(skill_api, skill_owner, make_skill_zip, HEADER)
    skill_api.client.delete(f"/api/skills/{skill_id}", headers=skill_owner)

    assert _get(skill_api, skill_owner, skill_id, part).status_code == 404
