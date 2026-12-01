# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Add the user's appearance preference."""

import sqlalchemy as sa

from alembic import op

revision = "e5f6a7b8c9d0"
down_revision = "d4e5f6a7b8c9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Schemas initialized from current ORM metadata already have this column.
    columns = sa.inspect(op.get_bind()).get_columns("users")
    if any(column["name"] == "theme" for column in columns):
        return

    op.add_column(
        "users",
        sa.Column("theme", sa.String(6), server_default="system", nullable=False),
    )


def downgrade() -> None:
    op.drop_column("users", "theme")
