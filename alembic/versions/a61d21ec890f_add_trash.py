# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Add reversible Trash state for prompts and skills."""

import sqlalchemy as sa

from alembic import op

revision = "a61d21ec890f"
down_revision = "e5f6a7b8c9d0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("trash_operations"):
        op.create_table(
            "trash_operations",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "actor_user_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
            ),
            sa.Column("session_binding_digest", sa.String(64)),
            sa.Column("entity_type", sa.String(16), nullable=False),
            sa.Column("target_ids", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("state", sa.String(16), nullable=False),
        )
    columns = {column["name"] for column in inspector.get_columns("prompts")}
    if "trashed_at" not in columns:
        op.add_column("prompts", sa.Column("trashed_at", sa.DateTime(timezone=True)))
    if "trash_operation_id" not in columns:
        if bind.dialect.name == "sqlite":
            # Inline REFERENCES avoids rebuilding prompts and dropping its FTS triggers.
            op.execute(
                "ALTER TABLE prompts ADD COLUMN trash_operation_id VARCHAR(36) "
                "CONSTRAINT fk_prompts_trash_operation_id REFERENCES trash_operations(id)"
            )
        else:
            op.add_column(
                "prompts",
                sa.Column(
                    "trash_operation_id",
                    sa.String(36),
                    sa.ForeignKey(
                        "trash_operations.id", name="fk_prompts_trash_operation_id"
                    ),
                ),
            )
    if not any(
        index["name"] == "idx_prompts_trash_purge"
        for index in inspector.get_indexes("prompts")
    ):
        op.create_index("idx_prompts_trash_purge", "prompts", ["trashed_at", "id"])
    if bind.dialect.name == "sqlite" and inspector.has_table("prompts_fts"):
        _replace_sqlite_fts_triggers(active_only=True)


def downgrade() -> None:
    if (
        op.get_bind()
        .execute(sa.text("SELECT 1 FROM prompts WHERE trashed_at IS NOT NULL LIMIT 1"))
        .first()
    ):
        raise RuntimeError(
            "Restore or permanently remove trashed items before downgrading."
        )
    bind = op.get_bind()
    if bind.dialect.name == "sqlite" and sa.inspect(bind).has_table("prompts_fts"):
        _replace_sqlite_fts_triggers(active_only=False)
    op.drop_index("idx_prompts_trash_purge", table_name="prompts")
    op.drop_column("prompts", "trash_operation_id")
    op.drop_column("prompts", "trashed_at")
    op.drop_table("trash_operations")


def _replace_sqlite_fts_triggers(*, active_only: bool) -> None:
    insert_where = " WHERE new.trashed_at IS NULL" if active_only else ""
    delete_where = " WHERE old.trashed_at IS NULL" if active_only else ""
    insert = (
        "INSERT INTO prompts_fts(rowid, title, prompt, note) "
        f"SELECT new.id, new.title, new.prompt, new.note{insert_where};"
    )
    delete = (
        "INSERT INTO prompts_fts(prompts_fts, rowid, title, prompt, note) "
        f"SELECT 'delete', old.id, old.title, old.prompt, old.note{delete_where};"
    )
    for suffix, operation, statements in (
        ("ai", "INSERT", insert),
        ("ad", "DELETE", delete),
        ("au", "UPDATE", delete + insert),
    ):
        name = f"prompts_fts_{suffix}"
        op.execute(f"DROP TRIGGER IF EXISTS {name}")
        op.execute(
            f"CREATE TRIGGER {name} AFTER {operation} ON prompts BEGIN {statements} END"
        )
