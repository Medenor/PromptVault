# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session

from src.db.models import User
from src.db.session import get_db
from src.services.trash_service import (
    TrashConflict,
    TrashNotFound,
    TrashService,
    publish_trash_audits,
)
from src.web.dependencies.auth import get_user_or_bypass
from src.web.dependencies.trash_session import read_trash_binding

router = APIRouter(prefix="/trash", tags=["Trash"])
UNDO_HEADER = "X-Undo-Operation-Id"


class OperationRequest(BaseModel):
    operation_id: UUID


def invalidate_trash_views() -> None:
    from src.web import app as web_app

    if web_app.data_service is not None:
        web_app.data_service._reset_state()


def commit_trash_mutation(db: Session) -> None:
    db.commit()
    invalidate_trash_views()
    publish_trash_audits(db)


@router.get("")
def list_trash(
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    user: User | None = Depends(get_user_or_bypass),
    db: Session = Depends(get_db),
):
    return TrashService(db).list_entries(user, offset, limit)


@router.post("/undo")
def undo_trash(
    body: OperationRequest,
    user: User | None = Depends(get_user_or_bypass),
    binding: str | None = Depends(read_trash_binding),
    db: Session = Depends(get_db),
):
    try:
        restored_ids = TrashService(db).undo(str(body.operation_id), user, binding)
    except TrashNotFound as exc:
        raise HTTPException(404, "Trash operation not found") from exc
    except TrashConflict as exc:
        raise HTTPException(409, "Trash operation is no longer available") from exc
    commit_trash_mutation(db)
    return {"restored_ids": restored_ids}


@router.post("/{item_id}/restore")
def restore_trash_item(
    item_id: int,
    user: User | None = Depends(get_user_or_bypass),
    db: Session = Depends(get_db),
):
    try:
        item = TrashService(db).restore(item_id, user)
    except TrashNotFound as exc:
        raise HTTPException(404, "Trash item not found") from exc
    commit_trash_mutation(db)
    return item


@router.delete("/{item_id}", status_code=204)
def delete_trash_item(
    item_id: int,
    body: OperationRequest,
    user: User | None = Depends(get_user_or_bypass),
    db: Session = Depends(get_db),
):
    try:
        TrashService(db).delete_permanently(item_id, str(body.operation_id), user)
    except TrashNotFound as exc:
        raise HTTPException(404, "Trash item not found") from exc
    except TrashConflict as exc:
        raise HTTPException(409, "Trash item changed. Confirm deletion again.") from exc
    commit_trash_mutation(db)
    return Response(status_code=204)
