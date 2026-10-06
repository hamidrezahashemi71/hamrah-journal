"""Localhost-only HTTP surface, GET only. Ported from HAMRAH's connector.

Binds 127.0.0.1 exclusively. There is no handler for any method but GET, and
the read-only guard refuses one being added (R6).

  GET /health    the connector is up; says nothing about the terminal
  GET /snapshot  200 with the terminal, its account, pending orders and open
                 positions; 503 when there is no terminal to read (a normal
                 state); 502 when the terminal answered with something this
                 connector cannot represent exactly
  GET /symbol?name=XAUUSD
                 200 with that symbol's contract specification as integers;
                 400 without a name; the same 503 and 502 as above

A NormalizeError reply carries `reason: "conversion"` so the journal can tell a
REFUSAL from a DEFECT. The broker's own numbers can make an exact conversion
impossible, and that is not this app answering wrongly - D-241 reserves
"unreadable" for a defect, and showing a refusal as one would be a lie about
whose problem it is.
"""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlparse

from . import CONNECTOR_VERSION
from .mt5_client import Mt5Error, TerminalAbsent
from .normalize import NormalizeError

BIND_HOST = "127.0.0.1"
DEFAULT_PORT = 18813  # HAMRAH's connector keeps 18812


def make_handler(client: Any) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        server_version = "HamrahJournalConnector"

        def _reply(self, status: int, body: dict[str, Any]) -> None:
            data = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:  # noqa: N802 - http.server API
            parsed = urlparse(self.path)
            path = parsed.path
            try:
                if path == "/health":
                    self._reply(200, {"ok": True, "connector_version": CONNECTOR_VERSION})
                elif path == "/snapshot":
                    self._reply(200, client.snapshot())
                elif path == "/symbol":
                    name = (parse_qs(parsed.query).get("name") or [""])[0].strip()
                    if name == "":
                        self._reply(400, {"ok": False, "error": "GET /symbol needs ?name=<symbol>"})
                    else:
                        self._reply(200, client.specification(name))
                else:
                    self._reply(404, {"ok": False, "error": f"unknown path {path}"})
            except TerminalAbsent as exc:
                self._reply(503, {"ok": False, "reason": "terminal", "error": str(exc)})
            except NormalizeError as exc:
                # A refusal, not a defect - see the module docstring.
                self._reply(502, {"ok": False, "reason": "conversion", "error": str(exc)})
            except Mt5Error as exc:
                self._reply(502, {"ok": False, "error": str(exc)})

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            pass

    return Handler


def make_server(client: Any, port: int) -> ThreadingHTTPServer:
    return ThreadingHTTPServer((BIND_HOST, port), make_handler(client))
