# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta, timezone

import pytest
from sqlalchemy.orm import sessionmaker

from src.db.models import (
    Prompt,
    PromptBranch,
    PromptShare,
    PromptVersion,
    SkillFile,
    SkillPackage,
    TrashAuditEvent,
    TrashOperation,
    User,
)
from src.db.repositories.prompt_repository import PromptRepository
from src.db.repositories.trash_repository import TrashAuditRepository
from src.db.repositories.version_repository import VersionRepository
from src.scheduler.trash_cleanup import purge_trash
from src.services.logging_service import logging_service
from src.services.trash_service import (
    RETENTION,
    TrashConflict,
    TrashService,
    publish_trash_audits,
)


def test_purge_drains_eligible_batches_and_retries_publication(
    db_dialect_matrix, monkeypatch
):
    session = db_dialect_matrix
    clock = datetime(2026, 12, 8, 12, tzinfo=UTC)
    owner = User(
        id="owner", username="owner", email="owner@example.com", password_hash="x"
    )
    session.add(owner)
    session.flush()
    ids = []
    for index in range(4):
        skill = Prompt(
            title=f"Skill {index}", prompt="skill", item_type="skill", user_id=owner.id
        )
        session.add(skill)
        session.flush()
        VersionRepository(session).append_main_version(
            skill, author="owner", message="Initial"
        )
        session.add(
            PromptShare(prompt_id=skill.id, grantee_user_id=owner.id, permission="read")
        )
        session.add(
            SkillPackage(
                prompt_id=skill.id,
                skill_identifier=f"skill-{index}",
                total_bytes=1,
                file_count=1,
                source_archive_name="x.zip",
                files_updated_at=clock,
            )
        )
        session.add(
            SkillFile(
                prompt_id=skill.id,
                path="x",
                path_folded="x",
                size=1,
                sha256="0" * 64,
                is_text=False,
                content=b"x",
            )
        )
        ids.append(skill.id)
    session.commit()

    service = TrashService(session)
    operation_id = service.move(ids, owner, None)
    items = service.prompts.lock_trash_targets(ids, in_trash=True)
    for item in items:
        item.trashed_at = clock - RETENTION
    items[-1].trashed_at += timedelta(microseconds=1)
    session.commit()

    @contextmanager
    def use_test_session():
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise

    monkeypatch.setattr("src.scheduler.trash_cleanup.get_db_session", use_test_session)
    event_ids = []
    interrupted = False

    def audit(**event):
        nonlocal interrupted
        event_ids.append(event["event_id"])
        if not interrupted:
            interrupted = True
            raise OSError("Interrupted after delivery")

    monkeypatch.setattr(logging_service, "log_audit_event", audit)
    publish_trash_audits(session)
    assert session.query(TrashAuditEvent).filter_by(published_at=None).count() == 4
    session.commit()
    assert purge_trash(now=clock, batch_size=2) == 3
    assert purge_trash(now=clock, batch_size=2) == 0
    assert event_ids[0] == event_ids[1]
    assert len(set(event_ids)) == 10
    assert session.query(TrashAuditEvent).filter_by(published_at=None).count() == 0
    for model in (PromptVersion, PromptBranch, PromptShare, SkillFile, SkillPackage):
        assert session.query(model).filter(model.prompt_id.in_(ids[:3])).count() == 0
        assert session.query(model).filter(model.prompt_id == ids[3]).count() == 1
    with pytest.raises(TrashConflict):
        service.delete_permanently(ids[3], operation_id, None, cutoff=clock - RETENTION)
    session.rollback()


def test_failed_permanent_delete_rolls_back_audit(db_dialect_matrix, monkeypatch):
    session = db_dialect_matrix
    item = Prompt(title="Example", prompt="body")
    session.add(item)
    session.flush()
    item_id = item.id
    session.commit()
    service = TrashService(session)
    operation_id = service.move([item_id], None, None)
    session.commit()

    def fail(_repo, _item_id):
        raise RuntimeError("Injected delete failure")

    monkeypatch.setattr(PromptRepository, "delete", fail)
    with pytest.raises(RuntimeError, match="Injected delete failure"):
        service.delete_permanently(item_id, operation_id, None)
    session.rollback()
    assert session.get(Prompt, item_id).trash_operation_id == operation_id
    assert session.query(TrashAuditEvent).count() == 1


def test_purge_rechecks_the_cycle_after_waiting_for_restore(postgres_db):
    session = postgres_db
    item = Prompt(title="Race", prompt="body")
    session.add(item)
    session.flush()
    item_id = item.id
    session.commit()
    service = TrashService(session)
    first = service.move([item_id], None, None)
    session.commit()
    service.restore(item_id, None)
    second = service.move([item_id], None, None)

    def competing_purge():
        with sessionmaker(bind=session.get_bind())() as contender:
            with pytest.raises(TrashConflict):
                TrashService(contender).delete_permanently(
                    item_id, first, None, cutoff=datetime.now(UTC)
                )

    with ThreadPoolExecutor(max_workers=1) as executor:
        result = executor.submit(competing_purge)
        try:
            session.commit()
        finally:
            session.rollback()
        result.result(timeout=5)
    assert session.get(Prompt, item_id).trash_operation_id == second


def test_purge_normalises_offsets_skips_conflicts_and_prunes_operations(
    db_dialect_matrix, monkeypatch
):
    session = db_dialect_matrix
    clock = datetime(2026, 12, 8, 10, tzinfo=UTC)
    items = [Prompt(title=name, prompt="body") for name in ("young", "stuck", "old")]
    session.add_all(items)
    session.flush()
    young_id, stuck_id, old_id = (item.id for item in items)
    session.commit()
    service = TrashService(session)
    ages = {
        young_id: RETENTION - timedelta(minutes=30),
        stuck_id: RETENTION + timedelta(days=2),
        old_id: RETENTION + timedelta(days=1),
    }
    operations = {}
    for item_id, age in ages.items():
        operations[item_id] = service.move([item_id], None, None)
        session.get(Prompt, item_id).trashed_at = clock - age
        session.get(TrashOperation, operations[item_id]).created_at = clock - age
        session.commit()

    @contextmanager
    def use_test_session():
        try:
            yield session
            session.commit()
        except Exception:
            session.rollback()
            raise

    delete = TrashService.delete_permanently

    def conflict_on_stuck(self, item_id, *args, **kwargs):
        if item_id == stuck_id:
            raise TrashConflict
        delete(self, item_id, *args, **kwargs)

    monkeypatch.setattr("src.scheduler.trash_cleanup.get_db_session", use_test_session)
    monkeypatch.setattr(TrashService, "delete_permanently", conflict_on_stuck)
    # The same instant, expressed one hour east of UTC.
    local = clock.astimezone(timezone(timedelta(hours=1)))
    assert purge_trash(now=local, batch_size=1) == 1
    assert session.get(Prompt, old_id) is None
    assert session.get(Prompt, young_id) is not None
    assert {row.id for row in session.query(TrashOperation)} == {
        operations[young_id],
        operations[stuck_id],
    }


def test_audit_publication_continues_after_a_short_batch(test_db_session, monkeypatch):
    session = test_db_session
    repository = TrashAuditRepository(session)
    for index in range(3):
        repository.record(action="prompt.trash", resource_id=str(index))
    session.commit()
    pending = TrashAuditRepository.pending
    # PostgreSQL can return fewer rows than requested while others are pending.
    monkeypatch.setattr(
        TrashAuditRepository, "pending", lambda self, _limit: pending(self, 1)
    )
    monkeypatch.setattr(logging_service, "log_audit_event", lambda **_event: None)
    publish_trash_audits(session, batch_size=2)
    assert session.query(TrashAuditEvent).filter_by(published_at=None).count() == 0
