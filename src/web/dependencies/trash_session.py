# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

import re
from hashlib import sha256
from secrets import token_urlsafe

from fastapi import Request, Response

from src.config.auth_config import auth_settings

COOKIE_NAME = "promptvault_trash_session"
_TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")


def _session_token(request: Request) -> str | None:
    value = request.cookies.get(COOKIE_NAME, "")
    return value if _TOKEN.fullmatch(value) else None


def read_trash_binding(request: Request) -> str | None:
    token = _session_token(request)
    if not auth_settings.auth_enabled and token:
        return sha256(token.encode("ascii")).hexdigest()
    return None


def issue_trash_binding(request: Request, response: Response) -> str | None:
    if auth_settings.auth_enabled:
        return None
    binding = read_trash_binding(request)
    if binding is not None:
        return binding
    token = token_urlsafe(32)
    # A TLS-terminating proxy that uvicorn does not trust leaves the scheme as
    # http. Reading its header here can only tighten the caller's own cookie.
    forwarded = request.headers.get("x-forwarded-proto", "").split(",")[0].strip()
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        samesite="lax",
        secure="https" in (request.url.scheme, forwarded),
    )
    return sha256(token.encode("ascii")).hexdigest()
