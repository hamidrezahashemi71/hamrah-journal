"""python -m hamrah_journal_connector run [--port N]

Serves on 127.0.0.1. Asks for no password and stores nothing: it attaches to
the terminal already running and logged in on this machine (D-239). It starts
whether or not a terminal is running; the journal reads its absence as normal.
"""

from __future__ import annotations

import argparse

from .mt5_client import Mt5Client
from .server import BIND_HOST, DEFAULT_PORT, make_server


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="hamrah_journal_connector")
    sub = parser.add_subparsers(dest="command", required=True)
    run = sub.add_parser("run", help="serve the read-only snapshot on 127.0.0.1")
    run.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = parser.parse_args(argv)

    server = make_server(Mt5Client(), args.port)
    print(f"hamrah-journal connector: http://{BIND_HOST}:{args.port} (read-only)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0
