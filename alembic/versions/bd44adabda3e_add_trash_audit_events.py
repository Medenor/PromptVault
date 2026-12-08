# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Add a transactional audit outbox for Trash."""

import sqlalchemy as sa

from alembic import op

revision = "bd44adabda3e"
down_revision = "a61d21ec890f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if sa.inspect(op.get_bind()).has_table("trash_audit_events"):
        return
    op.create_table(
        "trash_audit_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("published_at", sa.DateTime(timezone=True)),
        sa.Column("payload", sa.JSON(), nullable=False),
    )
    op.create_index(
        "idx_trash_audit_pending",
        "trash_audit_events",
        ["published_at", "created_at", "id"],
    )


def downgrade() -> None:
    op.drop_table("trash_audit_events")
