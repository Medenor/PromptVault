# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Allow-list for the address a user returns to after signing in.

Only allow-listed same-site pages are accepted. The same rules live in
``static/ts/utils/return-path.ts`` and both are tested against
``tests/fixtures/return_paths.json``.

Values are matched as received: the query parser has already URL-decoded them
once and they are never decoded a second time.
"""

import re
from urllib.parse import quote

from fastapi import Request
from fastapi.responses import RedirectResponse

PROTECTED_PAGE_PATHS = frozenset(
    {
        "/organize",
        "/backup-management",
        "/profile",
        "/auth/profile",
        "/admin/users",
        "/admin/sessions",
        "/admin/observability",
    }
)

# ``[0-9]`` rather than ``\d`` so only ASCII digits match, and ``fullmatch``
# rather than ``$`` so a trailing newline is rejected.
_ALLOWED_PATHS = (
    re.compile(r"/(favorites|shared|skills)?"),
    re.compile(r"/skills/[1-9][0-9]{0,17}"),
    re.compile(r"/((favorites|shared)/)?prompts/(new|[1-9][0-9]{0,17}(/edit)?)"),
    re.compile(
        r"/((favorites|shared)/)?prompts/[1-9][0-9]{0,17}"
        r"\?tab=history(&version=[A-Za-z0-9_-]{1,36})?"
    ),
)


def is_safe_return_path(raw: str) -> bool:
    """Return True when ``raw`` is a allow-listed same-site address.

    Args:
        raw: Candidate path, already URL-decoded once.

    Returns:
        bool: True only for a full match of an allowed page address.
    """
    path, _, query = raw.partition("?")
    if path in PROTECTED_PAGE_PATHS:
        return re.fullmatch(r"[!-~]*", query) is not None and "#" not in query
    return any(pattern.fullmatch(raw) for pattern in _ALLOWED_PATHS)


def return_path_or_root(raw: str | None) -> str:
    """Return ``raw`` when it is allowed, else the library root.

    Args:
        raw: Candidate path from the ``next`` parameter, or None.

    Returns:
        str: ``raw`` or ``"/"``.
    """
    if raw is not None and is_safe_return_path(raw):
        return raw
    return "/"


def redirect_to_login(request: Request) -> RedirectResponse:
    """Preserve the requested address and clear the unusable access cookie."""
    path = request.url.path
    if request.url.query:
        address = f"{path}?{request.url.query}"
        if is_safe_return_path(address):
            path = address

    location = "/auth/login"
    if path != "/" and is_safe_return_path(path):
        location += f"?next={quote(path, safe='')}"
    response = RedirectResponse(
        location,
        status_code=302,
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0",
        },
    )
    response.delete_cookie(key="access_token", path="/")
    return response
