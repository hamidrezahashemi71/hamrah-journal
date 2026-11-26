"""Localhost-only HTTP surface, GET only. Ported from HAMRAH's connector.

Binds 127.0.0.1 exclusively. There is no handler for any method but GET, and
the read-only guard refuses one being added (R6). A request whose `Host` is not
this machine's own name is refused with 403 before anything is read (SEC-1).

  GET /health    the connector is up; says nothing about the terminal. Also
                 which commit this process started from and the MetaTrader
                 functions it can call - "is the new code live?" (D-308)
  GET /snapshot  200 with the terminal, its account, pending orders and open
                 positions; 503 when there is no terminal to read (a normal
                 state); 502 when the terminal answered with something this
                 connector cannot represent exactly
  GET /live      200 with the account's balance and equity and its open positions,
                 each with its floating profit, swap and opening time - what
                 the journal's live risk guard polls (5L-A). No MetaTrader
                 function the snapshot does not already call; the same 503
                 and 502 as above
  GET /symbol?name=XAUUSD
                 200 with that symbol's contract specification as integers -
                 the broker's largest volume among them, to show and never to
                 enforce - and the login and server it was read beside (INSTR-1);
                 400 without a name; the same 503 and 502 as above
  GET /quote?name=XAUUSD
                 200 with that symbol's last Bid and Ask as integers at its own
                 scale, the time of that quote on the broker's clock, and the
                 login and server it was read beside (PLAN-1). Read from the same
                 `symbol_info` as /symbol - no further MetaTrader function. A side
                 with no price is null; 400 without a name; the same 503 and 502
  GET /deals?from=<unix>&to=<unix>[&clock_symbol=<symbol>]
                 200 with the executed deals in that window, the account they
                 were read beside, how many balance rows were left out, the
                 samples the journal measures the broker clock from, and whether
                 the terminal held its broker when it read the orders
                 (`connected`, reported - never a refusal); 400 unless
                 both bounds are whole seconds and from < to; the same 503 and
                 502 as above
  GET /bars?symbol=XAUUSD&from=<unix>&to=<unix>[&ohlc=1]
                 200 with that symbol's M1 bars in the window - each bar's time,
                 high and low, at the symbol's scale (EXIT-PRICE part 2, D-474),
                 and with ohlc=1 its open and close too (SIG-A, D-852);
                 400 without a symbol, unless the bounds are whole seconds
                 and from <= to - one minute is a window - or with an ohlc
                 that is not 1; the same 503 and 502 as above
  GET /recorder-events?account=53196379
                 200 with the recorder's event files for that account, verbatim
                 (day 23C, D-371); no MetaTrader call, so no 503; 400 unless
                 the account is digits
  GET /terminal-log?account=53196379&date=20261006
                 200 with that local day's log lines naming the account, or
                 its state when absent or unreadable; 400 unless both are
                 digits and the date is YYYYMMDD; the same 503 as above,
                 because the log's folder is the terminal's own

A NormalizeError reply carries `reason: "conversion"` so the journal can tell a
REFUSAL from a DEFECT. The broker's own numbers can make an exact conversion
impossible, and that is not this app answering wrongly - D-241 reserves
"unreadable" for a defect, and showing a refusal as one would be a lie about
whose problem it is.
"""

from __future__ import annotations

import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlparse

from . import CONNECTOR_VERSION
from .build_info import COMMIT
from .mt5_client import MT5_CALLS, Mt5Error, TerminalAbsent
from .normalize import NormalizeError
from .stop_files import LOG_DATE

BIND_HOST = "127.0.0.1"
DEFAULT_PORT = 18813  # HAMRAH's connector keeps 18812

# SEC-1 (D-1061, threat model H2): the names a request to this machine may give.
# A page that rebinds its own domain to 127.0.0.1 still sends that domain, and
# would otherwise read his positions and deals. The journal's rule, the same
# three names (server/http/local-request.ts).
LOOPBACK_NAMES = frozenset({"127.0.0.1", "localhost", "[::1]"})


def host_is_loopback(host: str | None) -> bool:
    """Whether a request's `Host` names this machine - its name without the
    port, any case. No `Host` at all is refused: every client this has sends one
    (the journal, the release, a browser)."""
    if not host:
        return False
    bracketed = re.fullmatch(r"(\[[^\]]+\])(?::\d+)?", host)
    name = bracketed.group(1) if bracketed else host.split(":")[0]
    return name.lower() in LOOPBACK_NAMES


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


def _bar_window(query: dict[str, list[str]]) -> tuple[int, int] | None:
    """The bars window, or None for a 400. **Whole seconds, and `from <= to`: one minute is a window.**

    A bar is named by its opening minute and both bounds are inclusive, so the
    journal asks for a single M1 bar as `from == to`. `_window`'s `from < to` is
    the deals' rule - an instant-to-instant span, where equal bounds hold nothing -
    and reusing it here answered 400 to every position with exactly one whole
    minute between its entry minute and its last exit's (UX-5, D-496).
    """
    try:
        unix_from = int((query.get("from") or [""])[0])
        unix_to = int((query.get("to") or [""])[0])
    except ValueError:
        return None
    return None if unix_from > unix_to else (unix_from, unix_to)


def _account(query: dict[str, list[str]]) -> int | None:
    """The account number a file read is for, or None for a 400: digits only, as the file names hold it."""
    raw = (query.get("account") or [""])[0]
    # Bounded, so a thousand-digit value is a 400 and never reaches int()'s own limit as an unanswered error.
    return int(raw) if raw.isdigit() and raw.isascii() and len(raw) <= 18 else None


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
            if not host_is_loopback(self.headers.get("Host")):
                self._reply(403, {"ok": False, "error": "this connector answers only to this machine's own name"})
                return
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
                elif path == "/live":
                    self._reply(200, client.live())
                elif path == "/symbol":
                    name = (parse_qs(parsed.query).get("name") or [""])[0].strip()
                    if name == "":
                        self._reply(400, {"ok": False, "error": "GET /symbol needs ?name=<symbol>"})
                    else:
                        self._reply(200, client.specification(name))
                elif path == "/quote":
                    name = (parse_qs(parsed.query).get("name") or [""])[0].strip()
                    if name == "":
                        self._reply(400, {"ok": False, "error": "GET /quote needs ?name=<symbol>"})
                    else:
                        self._reply(200, client.quote(name))
                elif path == "/deals":
                    query = parse_qs(parsed.query)
                    window = _window(query)
                    # Optional (WRAP-3-LIVE item 4): the symbol to sample the clock from when no deal gives one.
                    clock_symbol = (query.get("clock_symbol") or [""])[0].strip() or None
                    if window is None:
                        self._reply(
                            400,
                            {"ok": False, "error": "GET /deals needs ?from=<unix>&to=<unix>, whole seconds, from < to"},
                        )
                    else:
                        self._reply(200, client.deals(*window, clock_symbol=clock_symbol))
                elif path == "/bars":
                    query = parse_qs(parsed.query)
                    symbol = (query.get("symbol") or [""])[0].strip()
                    window = _bar_window(query)
                    # SIG-A (D-852): absent is the three-field bar every older reader expects; "1" adds open and close.
                    ohlc = (query.get("ohlc") or [""])[0]
                    if symbol == "" or window is None or ohlc not in ("", "1"):
                        self._reply(
                            400,
                            {"ok": False, "error": "GET /bars needs ?symbol=<symbol>&from=<unix>&to=<unix>[&ohlc=1], whole seconds, from <= to"},
                        )
                    elif ohlc == "1":
                        self._reply(200, client.bars(symbol, *window, ohlc=True))
                    else:
                        self._reply(200, client.bars(symbol, *window))
                elif path == "/recorder-events":
                    account = _account(parse_qs(parsed.query))
                    if account is None:
                        self._reply(400, {"ok": False, "error": "GET /recorder-events needs ?account=<number>"})
                    else:
                        self._reply(200, client.recorder_events(account))
                elif path == "/terminal-log":
                    query = parse_qs(parsed.query)
                    account = _account(query)
                    date = (query.get("date") or [""])[0]
                    if account is None or re.fullmatch(LOG_DATE, date) is None:
                        self._reply(
                            400,
                            {"ok": False, "error": "GET /terminal-log needs ?account=<number>&date=<YYYYMMDD>"},
                        )
                    else:
                        self._reply(200, client.terminal_log(account, date))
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
