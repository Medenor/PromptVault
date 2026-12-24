# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Prompt version-history routes.

Extracted from the original ``app.py`` god-file. Contains the version-related
endpoints for a prompt:

- ``GET  /prompts/{id}/versions``                     list version history
- ``GET  /prompts/{id}/versions/compare``             compare two versions
- ``GET  /prompts/{id}/versions/{version_id}``        get a specific version
- ``POST /prompts/{id}/versions/{version_id}/revert`` revert to a version

The router carries the ``/prompts`` prefix and is mounted under ``/api`` by
``routing_setup``, yielding the original ``/api/prompts/...`` paths.

Version reads are scoped through the repositories. Snapshot serialization and
cache invalidation reuse the app's prompt data service.
"""

import asyncio
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Form, Query, Request
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy.orm import Session, load_only

from src.config.auth_config import auth_settings
from src.db.models import Prompt
from src.db.models.user import User
from src.db.repositories.prompt_repository import PromptRepository
from src.db.repositories.version_repository import VersionRepository
from src.db.session import get_db
from src.services.logging_service import logging_service
from src.services.prompt_data_service_db import PromptDataService
from src.utils.diff_utils import compute_character_diffs, create_diff_executor
from src.web.dependencies.bypass import (
    get_current_user_or_default,
    get_optional_api_user,
)
from src.web.middleware.rate_limit import limiter, write_limit
from src.web.models import VersionRevertRequest
from src.web.routers.prompts_shared import (
    effective_permission,
    prompt_visibility_scope,
    reject_if_skill,
)
from src.web.utils.validation import validation_error_details

logger = logging_service.get_logger(__name__)

router = APIRouter(
    prefix="/prompts",
    tags=["Legacy"],
)

_diff_executor = create_diff_executor()


def _data_service():
    """Return the app-level data service (looked up lazily per request)."""
    from src.web import app as web_app

    return web_app.data_service


def _record_validation_event(*args, **kwargs):
    from src.web import app as web_app

    web_app.record_validation_event(*args, **kwargs)


def _check_read_access(prompt_id: int, user: User | None, db: Session) -> bool:
    # Only what the permission checks read: the content is not needed here.
    prompt = (
        PromptRepository(db)
        .active_query()
        .options(
            load_only(
                Prompt.item_type,
                Prompt.user_id,
                Prompt.legacy_public,
            )
        )
        .filter(Prompt.id == prompt_id)
        .first()
    )
    reject_if_skill(prompt, user, db)
    return prompt is not None and (
        not auth_settings.auth_enabled
        or effective_permission(prompt, user, db) is not None
    )


@router.get("/{prompt_id}/versions")
async def get_version_history(
    prompt_id: str,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
    user: User | None = Depends(get_optional_api_user),
    db: Session = Depends(get_db),
):
    """Get a page of snapshot metadata, newest version first."""
    try:
        prompt_id_int = int(prompt_id)
    except ValueError:
        return JSONResponse(status_code=400, content={"error": "Invalid prompt ID"})

    if not _check_read_access(prompt_id_int, user, db):
        return JSONResponse(status_code=404, content={"error": "Prompt not found"})

    repository = VersionRepository(db)
    total = repository.get_version_count(prompt_id_int)
    offset = (page - 1) * page_size
    versions = (
        repository.get_version_summaries(prompt_id_int, page_size, offset=offset)
        if offset < total
        else []
    )
    return JSONResponse(
        content={
            "items": [
                PromptDataService.version_summary(version) for version in versions
            ],
            "page": page,
            "page_size": page_size,
            "total": total,
            "has_next": offset + page_size < total,
        }
    )


@router.get("/{prompt_id}/versions/compare")
async def compare_versions(
    prompt_id: str,
    v1: str | None = None,
    v2: str | None = None,
    user: User | None = Depends(get_optional_api_user),
    db: Session = Depends(get_db),
):
    """Compare two versions of a prompt"""
    try:
        prompt_id_int = int(prompt_id)
    except ValueError:
        return JSONResponse(status_code=400, content={"error": "Invalid prompt ID"})

    if not v1 or not v2:
        return JSONResponse(
            status_code=400,
            content={"error": "Both v1 and v2 version IDs are required"},
        )

    if not _check_read_access(prompt_id_int, user, db):
        return JSONResponse(status_code=404, content={"error": "Prompt not found"})

    snapshots = VersionRepository(db).compare_versions(v1, v2)
    if snapshots is None or any(
        snapshot.prompt_id != prompt_id_int for snapshot in snapshots
    ):
        return JSONResponse(
            status_code=404, content={"error": "One or both versions not found"}
        )

    version1, version2 = (
        _data_service().version_to_dict(snapshot) for snapshot in snapshots
    )
    data1 = version1.get("data", {})
    data2 = version2.get("data", {})

    diff: dict[str, Any] = {"v1_id": v1, "v2_id": v2, "changes": {}}

    # String fields that get character-level diffs
    string_fields = ["title", "prompt", "note"]
    # Array/categorical fields that don't get diffs yet
    other_fields = ["category", "tags"]
    # Top-level metadata fields (outside the "data" sub-dict)
    metadata_fields = ["semantic_version"]

    changed = [field for field in string_fields if data1.get(field) != data2.get(field)]
    # Ensure prompt key appears when comparing different versions
    if (
        version1.get("version_id") != version2.get("version_id")
        and "prompt" not in changed
    ):
        changed.append("prompt")

    # Everything the worker needs is now plain data. Release the connection so
    # that comparisons waiting for it cannot exhaust the pool.
    db.close()
    diffs = await asyncio.get_running_loop().run_in_executor(
        _diff_executor,
        compute_character_diffs,
        [(data1.get(field), data2.get(field)) for field in changed],
    )
    for field, operations in zip(changed, diffs, strict=True):
        diff["changes"][field] = {
            "old": data1.get(field),
            "new": data2.get(field),
            "diff": operations,
        }

    # Process other fields without diffs (backward compatibility)
    for field in other_fields:
        val1 = data1.get(field)
        val2 = data2.get(field)
        if val1 != val2:
            diff["changes"][field] = {"old": val1, "new": val2}

    # Process metadata fields (top-level version attributes)
    for field in metadata_fields:
        val1 = version1.get(field)
        val2 = version2.get(field)
        if val1 != val2:
            diff["changes"][field] = {"old": val1, "new": val2}

    return JSONResponse(content=diff)


@router.get("/{prompt_id}/versions/{version_id}")
async def get_specific_version(
    prompt_id: str,
    version_id: str,
    user: User | None = Depends(get_optional_api_user),
    db: Session = Depends(get_db),
):
    """Get a specific version of a prompt"""
    try:
        prompt_id_int = int(prompt_id)
    except ValueError:
        return JSONResponse(status_code=400, content={"error": "Invalid prompt ID"})

    if not _check_read_access(prompt_id_int, user, db):
        return JSONResponse(status_code=404, content={"error": "Prompt not found"})

    snapshot = VersionRepository(db).get_by_version_id(version_id)
    if snapshot is None or snapshot.prompt_id != prompt_id_int:
        return JSONResponse(status_code=404, content={"error": "Version not found"})
    return JSONResponse(content=_data_service().version_to_dict(snapshot))


@router.post(
    "/{prompt_id}/versions/{version_id}/revert",
    responses={429: {"description": "Rate limit exceeded"}},
)
@limiter.limit(write_limit)
async def revert_to_version(
    prompt_id: str,
    version_id: str,
    request: Request,
    commit_message: str = Form("Revert to previous version"),
    user: User = Depends(get_current_user_or_default),
    db: Session = Depends(get_db),
):
    """Revert a prompt to a specific version with validation."""
    try:
        validated_data = VersionRevertRequest(commit_message=commit_message)

        prompt_id_int = int(prompt_id)
    except ValueError:
        return JSONResponse(status_code=400, content={"error": "Invalid prompt ID"})
    except ValidationError as e:
        _record_validation_event(
            endpoint="/api/prompts/version/revert",
            success=False,
            errors=[err.get("msg", "") for err in e.errors()],
        )
        return JSONResponse(
            status_code=422,
            content={
                "error": "Validation failed",
                "details": validation_error_details(e),
            },
        )

    prompt = PromptRepository(db).get_by_id(
        prompt_id_int, visible_to_user_id=prompt_visibility_scope(user)
    )
    reject_if_skill(prompt, user, db)
    if prompt is None:
        return JSONResponse(status_code=404, content={"error": "Prompt not found"})

    if auth_settings.auth_enabled:
        permission = effective_permission(prompt, user, db)
        if permission is None:
            return JSONResponse(status_code=404, content={"error": "Prompt not found"})
        if permission not in ("edit", "owner"):
            return JSONResponse(
                status_code=403,
                content={"error": "You don't have permission to revert this prompt."},
            )

    try:
        version = VersionRepository(db).revert_to_version(
            prompt,
            version_id,
            author=user.username if user else "system",
            message=validated_data.commit_message,
        )
        if version is None:
            return JSONResponse(status_code=404, content={"error": "Version not found"})
        new_version_id = version.version_id
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Failed to revert prompt %s", prompt_id_int)
        return JSONResponse(
            status_code=500, content={"error": "Failed to revert version"}
        )

    _data_service()._reset_state()
    logging_service.log_audit_event(
        action="prompt.update",
        resource_type="prompt",
        resource_id=str(prompt_id_int),
        version_id=new_version_id,
        commit_message=validated_data.commit_message,
    )
    _record_validation_event(
        endpoint="/api/prompts/version/revert",
        success=True,
    )
    return JSONResponse(
        content={
            "success": True,
            "message": f"Reverted to version {version_id}",
            "new_version_id": new_version_id,
        }
    )
