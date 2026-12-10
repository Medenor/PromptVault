# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""The live session a hand-made access token needs to be accepted."""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session


def open_session(
    user_id: str, family_id: str | None = None, session: Session | None = None
) -> str:
    """Create a session row for an existing user and return its family id.

    With ``session`` the row is flushed into that session; otherwise it is
    committed through a new one.
    """
    from src.db.repositories.session_repository import SessionRepository
    from src.db.session import SessionLocal

    family_id = family_id or str(uuid.uuid4())
    db = session or SessionLocal()
    try:
        SessionRepository(db).create_session(
            user_id=user_id,
            family_id=family_id,
            refresh_token_jti=str(uuid.uuid4()),
            expires_at=datetime.now(UTC) + timedelta(hours=1),
            device_info="tests",
            ip_address="127.0.0.1",
        )
        if session is None:
            db.commit()
        else:
            db.flush()
    finally:
        if session is None:
            db.close()
    return family_id
