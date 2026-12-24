# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Insert a :class:`~.dataset.Dataset` with bulk statements.

Tables are reflected from the database, so seeding does not depend on the
application's ORM models. Run at :data:`~scripts.benchmark.SEED_REVISION`.
"""

import warnings
from datetime import UTC, datetime, timedelta
from itertools import batched

import sqlalchemy as sa
from argon2 import PasswordHasher

from .dataset import PASSWORD, Dataset

_SEQUENCED = ("prompts", "categories", "tags")


def seed_database(url: str, dataset: Dataset) -> None:
    """Write every row of ``dataset`` to the empty, migrated database ``url``."""
    engine = sa.create_engine(url)
    metadata = _reflect(engine, list(dataset.tables))
    password_hash = PasswordHasher().hash(PASSWORD)
    now = datetime.now(UTC).replace(tzinfo=None)
    with engine.begin() as connection:
        for name, rows in dataset.tables.items():
            if name == "users":
                rows = [_user(row, password_hash) for row in rows]
            elif name == "prompts":
                rows = [_prompt(row, now) for row in rows]
            _insert(connection, metadata.tables[name], rows)
        if connection.dialect.name == "postgresql":
            _advance_sequences(connection)
        _add_trash_operations(connection)
    if engine.dialect.name == "postgresql":
        with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
            conn.execute(sa.text("VACUUM ANALYZE"))
    engine.dispose()


def _reflect(bind, tables: list[str]) -> sa.MetaData:
    metadata = sa.MetaData()
    with warnings.catch_warnings():
        # Case-insensitive unique indexes cannot be reflected; inserts ignore them.
        warnings.filterwarnings("ignore", "Skipped unsupported reflection")
        metadata.reflect(bind, only=tables)
    return metadata


def _advance_sequences(connection: sa.Connection) -> None:
    """Move id sequences past the explicit ids."""
    for name in _SEQUENCED:
        # pg_get_serial_sequence misses prompts_id_seq, which no column owns.
        default = connection.scalar(
            sa.text(
                "SELECT column_default FROM information_schema.columns "
                "WHERE table_name = :name AND column_name = 'id'"
            ),
            {"name": name},
        )
        sequence = default.split("'")[1]
        connection.execute(
            sa.text(f"SELECT setval(:sequence, (SELECT max(id) FROM {name}))"),
            {"sequence": sequence},
        )


def _insert(connection: sa.Connection, table: sa.Table, rows: list[dict]) -> None:
    for batch in batched(rows, 1000, strict=False):
        connection.execute(table.insert(), list(batch))


def _user(row: dict, password_hash: str) -> dict:
    return {
        **row,
        "password_hash": password_hash,
        "display_name": row["username"],
        "theme": "system",
        "is_active": True,
        "email_verified": True,
        "totp_enabled": False,
        "failed_login_attempts": 0,
        "must_change_password": False,
    }


def _prompt(row: dict, now: datetime) -> dict:
    values = dict(row)
    days = values.pop("trashed_days_ago")
    values["trashed_at"] = None if days is None else now - timedelta(days=days)
    return values


def _add_trash_operations(connection: sa.Connection) -> None:
    """Give each trashed item the operation row the application expects."""
    metadata = _reflect(connection, ["trash_operations", "prompts"])
    operations = metadata.tables["trash_operations"]
    prompts = metadata.tables["prompts"]
    trashed = connection.execute(
        sa.select(
            prompts.c.id, prompts.c.user_id, prompts.c.item_type, prompts.c.trashed_at
        ).where(prompts.c.trashed_at.is_not(None))
    ).all()
    rows, links = [], []
    for prompt_id, user_id, item_type, trashed_at in trashed:
        operation_id = f"00000000-0000-4000-8000-{prompt_id:012d}"
        rows.append(
            {
                "id": operation_id,
                "actor_user_id": user_id,
                "entity_type": item_type,
                "target_ids": [prompt_id],
                "created_at": trashed_at,
                "state": "pending",
            }
        )
        links.append({"item": prompt_id, "operation": operation_id})
    if rows:
        _insert(connection, operations, rows)
        connection.execute(
            prompts.update()
            .where(prompts.c.id == sa.bindparam("item"))
            .values(
                trash_operation_id=sa.bindparam("operation"),
                updated_at=prompts.c.updated_at,
            ),
            links,
        )
