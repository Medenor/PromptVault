# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Replace import locking against concurrent PostgreSQL writers."""

from concurrent.futures import ThreadPoolExecutor
from time import sleep

import pytest
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from src.db.models import Category, Prompt
from src.db.repositories import prompt_repository
from src.db.repositories.category_repository import CategoryRepository
from src.db.repositories.prompt_repository import PromptRepository
from src.services.trash_service import TrashService


def _seed(db):
    category = Category(name="seed")
    db.add(category)
    db.flush()
    prompt = Prompt(title="Original", prompt="Body", category_id=category.id)
    db.add(prompt)
    db.commit()
    return category.id, prompt.id


def _delete_category(db, category_id, prompt_id):
    """Writes prompts first, then categories."""
    repo = CategoryRepository(db)
    repo.clear_from_prompts(category_id)
    yield
    repo.delete(category_id)


def _edit_with_new_category(db, category_id, prompt_id):
    """The skill edit order: flush the item, then create its category."""
    db.get(Prompt, prompt_id).title = "Edited"
    db.flush()
    yield
    CategoryRepository(db).get_or_create("new")


def _trash_prompt(db, category_id, prompt_id):
    """Lock prompts before staging a reversible delete."""
    service = TrashService(db)
    service.prompts.lock_for_trash_write()
    targets = service.prompts.lock_trash_targets([prompt_id], in_trash=False)
    yield
    service.stage_move(targets, None)


@pytest.mark.parametrize(
    "writer", [_delete_category, _edit_with_new_category, _trash_prompt]
)
def test_replacement_lock_does_not_deadlock_with_writers(postgres_db, writer):
    category_id, prompt_id = _seed(postgres_db)
    sessions = sessionmaker(bind=postgres_db.get_bind())

    def lock():
        with sessions() as db:
            PromptRepository(db).lock_for_replacement()
            db.commit()

    with ThreadPoolExecutor(max_workers=1) as executor:
        postgres_db.execute(text("SET LOCAL lock_timeout = '5s'"))
        steps = writer(postgres_db, category_id, prompt_id)
        next(steps)
        locking = executor.submit(lock)
        try:
            sleep(0.5)
            assert not locking.done(), "Replacement should wait for the writer"
            next(steps, None)
            postgres_db.commit()
        finally:
            postgres_db.rollback()
        locking.result(timeout=15)


def test_replacement_lock_gives_up_while_a_writer_stays_open(postgres_db, monkeypatch):
    _, prompt_id = _seed(postgres_db)
    monkeypatch.setattr(prompt_repository, "_REPLACEMENT_LOCK_TIMEOUT_SECONDS", 0.2)
    postgres_db.get(Prompt, prompt_id).title = "Uncommitted"
    postgres_db.flush()

    with sessionmaker(bind=postgres_db.get_bind())() as db:
        with pytest.raises(OperationalError):
            PromptRepository(db).lock_for_replacement()
