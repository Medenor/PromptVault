# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from src.db.models import Prompt, TrashAuditEvent, TrashOperation
from src.db.repositories.base import BaseRepository


class TrashOperationRepository(BaseRepository[TrashOperation]):
    def __init__(self, session: Session):
        super().__init__(TrashOperation, session)

    def lock_operation(self, operation_id: str) -> TrashOperation | None:
        return (
            self.session.query(TrashOperation)
            .filter(TrashOperation.id == operation_id)
            .with_for_update()
            .first()
        )

    def prune_unreferenced(self, created_before: datetime) -> None:
        """Drop old operations that no item in Trash points to any more."""
        referenced = select(Prompt.trash_operation_id).where(
            Prompt.trash_operation_id.is_not(None)
        )
        self.session.query(TrashOperation).filter(
            TrashOperation.created_at <= created_before,
            TrashOperation.id.not_in(referenced),
        ).delete(synchronize_session=False)


class TrashAuditRepository(BaseRepository[TrashAuditEvent]):
    def __init__(self, session: Session):
        super().__init__(TrashAuditEvent, session)

    def record(self, **payload: Any) -> None:
        self.session.add(
            TrashAuditEvent(
                id=str(uuid4()), created_at=datetime.now(UTC), payload=payload
            )
        )

    def pending(self, limit: int) -> list[TrashAuditEvent]:
        return (
            self.session.query(TrashAuditEvent)
            .filter(TrashAuditEvent.published_at.is_(None))
            .order_by(TrashAuditEvent.created_at, TrashAuditEvent.id)
            .limit(limit)
            .with_for_update(skip_locked=True)
            .all()
        )
