# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Existing prompt graphs survive the Trash migration on both databases."""

import os
from datetime import UTC, datetime

import pytest
import sqlalchemy as sa
from alembic.config import Config
from fixtures.skills.schema_helpers import pre_trash_metadata

from alembic import command
from src.db.config import db_settings

PRE_TRASH = "e5f6a7b8c9d0"
TRASH = "a61d21ec890f"
PG_URL = os.getenv("DATABASE_URL", "")


@pytest.fixture(params=["sqlite", "postgresql"])
def legacy_db(request, tmp_path, monkeypatch):
    if request.param == "postgresql" and not PG_URL.startswith("postgresql"):
        pytest.skip("needs a disposable PostgreSQL database")

    sqlite_path = tmp_path / "legacy.db"
    url = f"sqlite:///{sqlite_path}" if request.param == "sqlite" else PG_URL
    monkeypatch.setattr(db_settings, "DATABASE_URL", url)
    engine = sa.create_engine(url)
    schema = pre_trash_metadata()
    schema.create_all(engine)
    cfg = Config("alembic.ini")
    command.stamp(cfg, PRE_TRASH)
    try:
        yield cfg, engine, schema.tables
    finally:
        schema.drop_all(engine)
        with engine.begin() as conn:
            conn.execute(sa.text("DROP TABLE IF EXISTS alembic_version"))
        engine.dispose()


def test_upgrade_preserves_existing_items_and_dependents(legacy_db):
    cfg, engine, tables = legacy_db
    now = datetime.now(UTC)
    with engine.begin() as conn:
        for user in ("owner", "reader"):
            conn.execute(
                tables["users"].insert(),
                {
                    "id": user,
                    "username": user,
                    "email": f"{user}@example.com",
                    "password_hash": "x",
                    "role": "user",
                },
            )
        for item_id, item_type in ((1, "prompt"), (2, "skill")):
            conn.execute(
                tables["prompts"].insert(),
                {
                    "id": item_id,
                    "title": item_type,
                    "prompt": "contents",
                    "user_id": "owner",
                    "item_type": item_type,
                },
            )
            conn.execute(
                tables["prompt_versions"].insert(),
                {
                    "prompt_id": item_id,
                    "version_id": f"v{item_id}",
                    "version_number": 1,
                    "created_at": now,
                },
            )
            conn.execute(
                tables["prompt_shares"].insert(),
                {
                    "prompt_id": item_id,
                    "grantee_user_id": "reader",
                    "permission": "read",
                },
            )
        conn.execute(
            tables["skill_packages"].insert(),
            {
                "prompt_id": 2,
                "skill_identifier": "legacy-skill",
                "total_bytes": 1,
                "file_count": 1,
                "source_archive_name": "legacy.zip",
                "files_updated_at": now,
            },
        )

    command.upgrade(cfg, TRASH)
    try:
        with engine.connect() as conn:
            assert conn.execute(
                sa.text(
                    "SELECT id, item_type, trashed_at, trash_operation_id FROM prompts ORDER BY id"
                )
            ).all() == [(1, "prompt", None, None), (2, "skill", None, None)]
            assert conn.execute(
                sa.text(
                    "SELECT prompt_id, version_id FROM prompt_versions ORDER BY prompt_id"
                )
            ).all() == [(1, "v1"), (2, "v2")]
            assert conn.execute(
                sa.text(
                    "SELECT prompt_id, permission FROM prompt_shares ORDER BY prompt_id"
                )
            ).all() == [(1, "read"), (2, "read")]
            assert conn.execute(
                sa.text("SELECT prompt_id, skill_identifier FROM skill_packages")
            ).one() == (2, "legacy-skill")
            assert (
                conn.execute(
                    sa.text("SELECT COUNT(*) FROM trash_operations")
                ).scalar_one()
                == 0
            )
    finally:
        command.downgrade(cfg, PRE_TRASH)
