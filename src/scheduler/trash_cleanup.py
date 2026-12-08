# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Bounded daily cleanup for expired Trash items."""

from datetime import UTC, datetime

from src.db.session import get_db_session
from src.services.logging_service import logging_service
from src.services.trash_service import (
    RETENTION,
    TrashConflict,
    TrashNotFound,
    TrashService,
    publish_trash_audits,
)

logger = logging_service.get_logger(__name__)


def purge_trash(*, now: datetime | None = None, batch_size: int = 100) -> int:
    if batch_size < 1:
        raise ValueError("Trash purge batch size must be positive.")
    if now is not None and now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    # SQLite compares stored wall-clock strings, so the cutoff must be in UTC.
    cutoff = (now or datetime.now(UTC)).astimezone(UTC) - RETENTION
    deleted = 0
    skipped: set[int] = set()
    try:
        while True:
            with get_db_session() as session:
                publish_trash_audits(session)
                candidates = TrashService(session).prompts.purge_candidates(
                    cutoff, batch_size, exclude=skipped
                )
            if not candidates:
                break
            for item_id, operation_id in candidates:
                with get_db_session() as session:
                    try:
                        TrashService(session).delete_permanently(
                            item_id, operation_id, None, cutoff=cutoff
                        )
                    except TrashNotFound, TrashConflict:
                        skipped.add(item_id)
                        continue
                deleted += 1
        with get_db_session() as session:
            TrashService(session).operations.prune_unreferenced(cutoff)
    except Exception:
        logger.exception("Trash purge failed")
        raise
    logger.info("Trash purge completed", extra={"purged_count": deleted})
    return deleted
