# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Static files that send the gzip copy the frontend build wrote next to them.

Only for public, content-hashed build output. API responses and pages stay
uncompressed: they mix secrets with request-controlled text (BREACH).
"""

import mimetypes
import os

from fastapi.staticfiles import StaticFiles
from starlette.datastructures import Headers
from starlette.responses import FileResponse, Response
from starlette.staticfiles import NotModifiedResponse
from starlette.types import Scope


def _accepts_gzip(accept_encoding: str) -> bool:
    """True when ``Accept-Encoding`` lists gzip with a non-zero quality."""
    for offer in accept_encoding.lower().split(","):
        coding, _, parameters = offer.partition(";")
        if coding.strip() != "gzip":
            continue
        name, _, value = parameters.partition("=")
        if name.strip() != "q":
            return True
        try:
            return float(value) > 0
        except ValueError:
            return False
    return False


class PrecompressedStaticFiles(StaticFiles):
    """StaticFiles that serves ``<file>.gz`` to clients that accept gzip."""

    def file_response(
        self,
        full_path: str | os.PathLike[str],
        stat_result: os.stat_result,
        scope: Scope,
        status_code: int = 200,
    ) -> Response:
        """Build the response for a found file, preferring its gzip copy.

        Args:
            full_path: File found for the request
            stat_result: Its ``stat``
            scope: ASGI request scope
            status_code: Status to send

        Returns:
            The gzip copy, the file itself, or 304 Not Modified
        """
        compressed = f"{os.fspath(full_path)}.gz"
        try:
            compressed_stat = os.stat(compressed)
        except OSError:
            return super().file_response(full_path, stat_result, scope, status_code)

        request_headers = Headers(scope=scope)
        headers = {"Vary": "Accept-Encoding"}
        # A byte range refers to the file as it is, so ranges are not compressed.
        if "range" in request_headers or not _accepts_gzip(
            request_headers.get("accept-encoding", "")
        ):
            response = super().file_response(full_path, stat_result, scope, status_code)
            response.headers.update(headers)
            return response

        response = FileResponse(
            compressed,
            status_code=status_code,
            headers={**headers, "Content-Encoding": "gzip"},
            media_type=mimetypes.guess_type(full_path)[0] or "text/plain",
            stat_result=compressed_stat,
        )
        if self.is_not_modified(response.headers, request_headers):
            return NotModifiedResponse(response.headers)
        return response
