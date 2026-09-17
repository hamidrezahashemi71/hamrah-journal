"""Localhost-only HTTP surface, GET only. Ported from HAMRAH's connector.

Binds 127.0.0.1 exclusively. There is no handler for any method but GET, and
the read-only guard refuses one being added (R6).

  GET /health    the connector is up; says nothing about the terminal
  GET /snapshot  200 with the terminal, its account, pending orders and open
                 positions; 503 when there is no terminal to read (a normal
                 state); 502 when the terminal answered with something this
                 connector cannot represent exactly
"""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlparse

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
            path = urlparse(self.path).path
            try:
                if path == "/health":
                    self._reply(200, {"ok": True, "connector_version": CONNECTOR_VERSION})
                elif path == "/snapshot":
                    self._reply(200, client.snapshot())
                else:
                    self._reply(404, {"ok": False, "error": f"unknown path {path}"})
            except TerminalAbsent as exc:
                self._reply(503, {"ok": False, "reason": "terminal", "error": str(exc)})
            except (Mt5Error, NormalizeError) as exc:
                self._reply(502, {"ok": False, "error": str(exc)})

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            pass

    return Handler


def make_server(client: Any, port: int) -> ThreadingHTTPServer:
    return ThreadingHTTPServer((BIND_HOST, port), make_handler(client))
