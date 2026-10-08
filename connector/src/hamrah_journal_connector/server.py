"""Localhost-only HTTP surface, GET only. Ported from HAMRAH's connector.

Binds 127.0.0.1 exclusively. There is no handler for any method but GET, and
the read-only guard refuses one being added (R6).

  GET /health    the connector is up; says nothing about the terminal. Also
                 which commit this process started from and the MetaTrader
                 functions it can call - "is the new code live?" (D-308)
  GET /snapshot  200 with the terminal, its account, pending orders and open
                 positions; 503 when there is no terminal to read (a normal
                 state); 502 when the terminal answered with something this
                 connector cannot represent exactly
  GET /symbol?name=XAUUSD
                 200 with that symbol's contract specification as integers;
                 400 without a name; the same 503 and 502 as above
  GET /deals?from=<unix>&to=<unix>
                 200 with the executed deals in that window, the account they
                 were read beside, how many balance rows were left out, and the
                 samples the journal measures the broker clock from; 400 unless
                 both bounds are whole seconds and from < to; the same 503 and
                 502 as above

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
from .build_info import COMMIT
from .mt5_client import MT5_CALLS, Mt5Error, TerminalAbsent
from .normalize import NormalizeError

BIND_HOST = "127.0.0.1"
DEFAULT_PORT = 18813  # HAMRAH's connector keeps 18812


def _window(query: dict[str, list[str]]) -> tuple[int, int] | None:
    """The deal window, or None for a 400. **Whole seconds, in order, or nothing.**

    The bounds are passed to MetaTrader as integers on purpose - given a naive
    `datetime` it reads the window in the host's time zone, which is not the clock
    the stamps are on. A bound that is not a whole number of seconds is therefore
    not a value to round; it is a caller that has misunderstood which clock this
    window is in, and it gets told so.
    """
    try:
        unix_from = int((query.get("from") or [""])[0])
        unix_to = int((query.get("to") or [""])[0])
    except ValueError:
        return None
    return None if unix_from >= unix_to else (unix_from, unix_to)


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
                    self._reply(200, {
                        "ok": True,
                        "connector_version": CONNECTOR_VERSION,
                        # Both read when this process loaded them, not now (D-308).
                        "commit": COMMIT,
                        "allow_list": list(MT5_CALLS),
                    })
                elif path == "/snapshot":
                    self._reply(200, client.snapshot())
                elif path == "/symbol":
                    name = (parse_qs(parsed.query).get("name") or [""])[0].strip()
                    if name == "":
                        self._reply(400, {"ok": False, "error": "GET /symbol needs ?name=<symbol>"})
                    else:
                        self._reply(200, client.specification(name))
                elif path == "/deals":
                    window = _window(parse_qs(parsed.query))
                    if window is None:
                        self._reply(
                            400,
                            {"ok": False, "error": "GET /deals needs ?from=<unix>&to=<unix>, whole seconds, from < to"},
                        )
                    else:
                        self._reply(200, client.deals(*window))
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
