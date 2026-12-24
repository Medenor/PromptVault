# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

from concurrent.futures import ThreadPoolExecutor
from queue import Queue
from threading import Event
from time import monotonic, sleep

import pytest
from sqlalchemy import text
from sqlalchemy.exc import InvalidRequestError
from sqlalchemy.orm import sessionmaker

from src.db.models import Prompt, Tag
from src.db.repositories.prompt_repository import PromptRepository
from src.db.repositories.version_repository import VersionRepository
from src.services.prompt_data_service_db import PromptDataService


def test_overlapping_edits_keep_prompt_tags_and_main_history_consistent(postgres_db):
    sessions = sessionmaker(bind=postgres_db.get_bind())
    original_tag = Tag(name="original")
    first_tag = Tag(name="first")
    second_tag = Tag(name="second")
    postgres_db.add_all([original_tag, first_tag, second_tag])
    prompt = Prompt(title="Original", prompt="Initial body", tags=[original_tag])
    postgres_db.add(prompt)
    postgres_db.flush()
    prompt_id = prompt.id
    initial_id = (
        VersionRepository(postgres_db)
        .append_main_version(prompt, "owner", "Create")
        .version_id
    )
    postgres_db.commit()

    second_pid = Queue[int](maxsize=1)
    first_write_staged = Event()

    def edit_from_stale_session():
        with sessions() as db:
            db.execute(text("SET LOCAL lock_timeout = '10s'"))
            stale = db.get(Prompt, prompt_id)
            assert stale.title == "Original"
            assert [tag.name for tag in stale.tags] == ["original"]
            second_pid.put(db.scalar(text("SELECT pg_backend_pid()")))
            assert first_write_staged.wait(timeout=10)

            PromptRepository(db).apply_update(
                stale,
                db.query(Tag).filter_by(name="second").all(),
                title="Original",
                prompt="Second body",
            )
            version = VersionRepository(db).append_main_version(
                stale, "second-editor", "Second edit"
            )
            version_id = version.version_id
            db.commit()
            return version_id

    with ThreadPoolExecutor(max_workers=1) as executor:
        second_write = executor.submit(edit_from_stale_session)
        try:
            pid = second_pid.get(timeout=10)
            first_pid = postgres_db.scalar(text("SELECT pg_backend_pid()"))
            PromptRepository(postgres_db).apply_update(
                postgres_db.get(Prompt, prompt_id),
                [first_tag],
                title="First edit",
                prompt="First body",
            )
            first_id = (
                VersionRepository(postgres_db)
                .append_main_version(prompt, "first-editor", "First edit")
                .version_id
            )
            first_write_staged.set()
            deadline = monotonic() + 5
            while monotonic() < deadline:
                blockers = postgres_db.scalar(
                    text("SELECT pg_blocking_pids(:pid)"), {"pid": pid}
                )
                if first_pid in blockers:
                    break
                if second_write.done():
                    second_write.result()
                    break
                sleep(0.01)
            else:
                blockers = []
            assert first_pid in blockers, "Second edit should wait on the first write"
            postgres_db.commit()
        finally:
            first_write_staged.set()
            postgres_db.rollback()

        second_id = second_write.result(timeout=10)

    with sessions() as db:
        saved = db.get(Prompt, prompt_id)
        assert [version.version_number for version in saved.versions] == [1, 2, 3]
        assert [version.version_id for version in saved.versions] == [
            initial_id,
            first_id,
            second_id,
        ]
        assert [version.parent_version_id for version in saved.versions] == [
            None,
            initial_id,
            first_id,
        ]
        assert [version.tags for version in saved.versions] == [
            ["original"],
            ["first"],
            ["second"],
        ]
        assert [(version.title, version.prompt) for version in saved.versions] == [
            ("Original", "Initial body"),
            ("First edit", "First body"),
            ("Original", "Second body"),
        ]
        assert saved.title == "Original"
        assert saved.prompt == "Second body"
        assert [tag.name for tag in saved.tags] == ["second"]
        assert {
            branch.branch_name: branch.current_version_id for branch in saved.branches
        } == {"main": second_id}


def test_timeline_page_loads_only_summary_columns(postgres_db):
    prompt = Prompt(title="History", prompt="Body 1")
    postgres_db.add(prompt)
    postgres_db.flush()
    repository = VersionRepository(postgres_db)
    for number in range(1, 4):
        prompt.prompt = f"Body {number}"
        repository.append_main_version(prompt, "owner", f"Edit {number}")
    postgres_db.commit()
    prompt_id = prompt.id
    postgres_db.expunge_all()

    assert repository.get_version_count(prompt_id) == 3
    page = repository.get_version_summaries(prompt_id, 2, offset=1)

    assert [version.version_number for version in page] == [2, 1]
    assert [PromptDataService.version_summary(v)["message"] for v in page] == [
        "Edit 2",
        "Edit 1",
    ]
    with pytest.raises(InvalidRequestError):
        _ = page[0].prompt
