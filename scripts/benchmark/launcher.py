# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at https://mozilla.org/MPL/2.0/.

"""Serve the measured checkout's ``src.web.app`` with benchmark counters.

Run by the harness as ``python -P launcher.py APP_ROOT SOCKET_FD``.
"""

import socket
import sys
from pathlib import Path

# Appended last, so nothing here can shadow the application or its packages.
sys.path.append(str(Path(__file__).resolve().parent.parent))


def main() -> None:
    app_root = Path(sys.argv[1]).resolve()
    listener = socket.socket(fileno=int(sys.argv[2]))

    import uvicorn
    from benchmark.instrumentation import BenchMiddleware, install_listeners

    install_listeners()
    import src
    from src.web.app import app

    if not Path(src.__file__).resolve().is_relative_to(app_root):
        raise SystemExit("The server imported src from outside --app-root")
    config = uvicorn.Config(BenchMiddleware(app), access_log=False)
    uvicorn.Server(config).run(sockets=[listener])


if __name__ == "__main__":
    main()
