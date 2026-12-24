# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Version history reads: what they load, who may make them, and that a slow
comparison does not hold up other requests."""

import asyncio
import random
import sys
from concurrent.futures import InterpreterPoolExecutor

import httpx
import pytest
from fixtures.skills.api_helpers import SkillApi
from sqlalchemy import event
from sqlalchemy.engine import Engine

from src.services.diff_runner import DiffRunner

OWNER_ID = "history-owner-id"
READER_ID = "history-reader-id"


@pytest.fixture
def owner(skill_api: SkillApi) -> dict:
    return skill_api.make_user(OWNER_ID, "history_owner", role="editor")


@pytest.fixture
def reader(skill_api: SkillApi) -> dict:
    return skill_api.make_user(READER_ID, "history_reader", role="editor")


def _create(api: SkillApi, headers: dict, body: str) -> str:
    response = api.client.post(
        "/api/prompts", headers=headers, data={"title": "History", "prompt": body}
    )
    assert response.status_code == 201, response.text
    return f"/api/prompts/{response.json()['prompt_id']}"


def _edit(
    api: SkillApi, headers: dict, path: str, body: str, title: str = "History"
) -> None:
    response = api.client.put(
        path, headers=headers, data={"title": title, "prompt": body}
    )
    assert response.status_code == 200, response.text


def _history(api: SkillApi, headers: dict, path: str, **params: int) -> dict:
    response = api.client.get(f"{path}/versions", headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def _rebuild(diff: list[dict]) -> tuple[str, str]:
    return (
        "".join(part["text"] for part in diff if part["op"] != "insert"),
        "".join(part["text"] for part in diff if part["op"] != "delete"),
    )


def test_timeline_reads_no_snapshot_or_prompt_content(skill_api, owner):
    path = _create(skill_api, owner, "first secret body")
    for number in range(2, 6):
        _edit(skill_api, owner, path, f"body {number}")

    statements: list[str] = []

    def record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    def timeline_statements(page_size: int) -> list[str]:
        statements.clear()
        _history(skill_api, owner, path, page_size=page_size)
        return list(statements)

    event.listen(Engine, "before_cursor_execute", record)
    try:
        one = timeline_statements(1)
        all_five = timeline_statements(5)
    finally:
        event.remove(Engine, "before_cursor_execute", record)

    # No query per row, and no content column anywhere on the path.
    assert len(all_five) == len(one)
    selected = " ".join(all_five)
    assert "prompt_versions.version_number" in selected
    for column in (
        "prompts.prompt AS",
        "prompts.note",
        "prompt_versions.prompt AS",
        "prompt_versions.note",
        "prompt_versions.tags",
        "prompt_versions.title",
    ):
        assert column not in selected


def test_ordering_across_pages_and_revert_keeps_history(skill_api, owner):
    path = _create(skill_api, owner, "body 1")
    for number in range(2, 8):
        _edit(skill_api, owner, path, f"body {number}")

    pages = [
        _history(skill_api, owner, path, page=page, page_size=3) for page in (1, 2, 3)
    ]
    items = [item for page in pages for item in page["items"]]
    assert [item["version_number"] for item in items] == [7, 6, 5, 4, 3, 2, 1]
    assert [page["has_next"] for page in pages] == [True, True, False]
    for newer, older in zip(items, items[1:], strict=False):
        assert newer["parents"] == [older["version_id"]]

    oldest = items[-1]["version_id"]
    response = skill_api.client.post(f"{path}/versions/{oldest}/revert", headers=owner)
    assert response.status_code == 200, response.text

    after = _history(skill_api, owner, path, page_size=100)["items"]
    assert after[1:] == items
    assert after[0]["version_id"] == response.json()["new_version_id"]
    assert after[0]["version_number"] == 8
    assert after[0]["parents"] == [items[0]["version_id"]]
    detail = skill_api.client.get(
        f"{path}/versions/{after[0]['version_id']}", headers=owner
    ).json()
    assert detail["data"]["prompt"] == "body 1"


@pytest.mark.parametrize("permission", ["read", "edit"])
def test_shared_history_access_ends_with_the_grant(
    skill_api, owner, reader, permission
):
    path = _create(skill_api, owner, "shared body 1")
    _edit(skill_api, owner, path, "shared body 2")
    grant = {"identifier": "history_reader", "permission": permission}
    granted = skill_api.client.post(f"{path}/shares", headers=owner, json=grant)
    assert granted.status_code == 201, granted.text

    items = _history(skill_api, reader, path)["items"]
    newest, oldest = items[0]["version_id"], items[1]["version_id"]
    reads = (
        f"{path}/versions",
        f"{path}/versions/{oldest}",
        f"{path}/versions/compare?v1={oldest}&v2={newest}",
    )
    for url in reads:
        assert skill_api.client.get(url, headers=reader).status_code == 200, url
    reverted = skill_api.client.post(f"{path}/versions/{oldest}/revert", headers=reader)
    assert reverted.status_code == (200 if permission == "edit" else 403)

    revoked = skill_api.client.delete(f"{path}/shares/{READER_ID}", headers=owner)
    assert revoked.status_code == 200, revoked.text
    for url in reads:
        response = skill_api.client.get(url, headers=reader)
        assert response.status_code == 404, url
        assert "shared body" not in response.text


def test_compare_rebuilds_both_versions_exactly(skill_api, owner):
    old = "Summarise the report.\nUse three bullets.\nÉtat : brouillon 🚧\n"
    new = "Summarise the quarterly report.\nUse five bullets.\nÉtat : final ✅\n"
    path = _create(skill_api, owner, old)
    _edit(skill_api, owner, path, new, title="Quarterly history")
    second, first = [
        item["version_id"] for item in _history(skill_api, owner, path)["items"]
    ]

    changes = skill_api.client.get(
        f"{path}/versions/compare", headers=owner, params={"v1": first, "v2": second}
    ).json()["changes"]

    assert _rebuild(changes["prompt"]["diff"]) == (old, new)
    assert _rebuild(changes["title"]["diff"]) == ("History", "Quarterly history")


def test_compare_still_answers_when_the_interpreter_cannot_start(
    skill_api, owner, monkeypatch
):
    # The routers package exports the APIRouter under the module's name.
    prompts_versions_router = sys.modules["src.web.routers.prompts_versions_router"]
    executor = InterpreterPoolExecutor(
        max_workers=1, initializer=exec, initargs=("import no_such_module",)
    )
    monkeypatch.setattr(prompts_versions_router, "_diff_runner", DiffRunner(executor))
    path = _create(skill_api, owner, "first wording")
    _edit(skill_api, owner, path, "second wording")
    second, first = [
        item["version_id"] for item in _history(skill_api, owner, path)["items"]
    ]

    for _ in range(2):
        response = skill_api.client.get(
            f"{path}/versions/compare",
            headers=owner,
            params={"v1": first, "v2": second},
        )
        assert response.status_code == 200, response.text
        diff = response.json()["changes"]["prompt"]["diff"]
        assert _rebuild(diff) == ("first wording", "second wording")


def test_other_requests_are_served_during_a_slow_comparison(skill_api, owner):
    # Unrelated texts run diff-match-patch into its one-second budget.
    rng = random.Random(359)
    old, new = ("".join(rng.choices("abcdefgh ", k=20_000)) for _ in range(2))
    path = _create(skill_api, owner, old)
    _edit(skill_api, owner, path, new)
    second, first = [
        item["version_id"] for item in _history(skill_api, owner, path)["items"]
    ]

    params = {"v1": first, "v2": second}
    transport = httpx.ASGITransport(app=skill_api.client.app)

    async def overlap() -> tuple[httpx.Response, httpx.Response, bool]:
        async with httpx.AsyncClient(
            transport=transport, base_url="http://test", headers=owner
        ) as client:
            comparison = asyncio.create_task(
                client.get(f"{path}/versions/compare", params=params)
            )
            await asyncio.sleep(0.2)
            history = await client.get(f"{path}/versions")
            still_comparing = not comparison.done()
            return history, await comparison, still_comparing

    history, response, still_comparing = asyncio.run(overlap())

    assert history.status_code == 200
    assert still_comparing
    assert response.status_code == 200
    assert _rebuild(response.json()["changes"]["prompt"]["diff"]) == (old, new)
