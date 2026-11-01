"""The replay's HTTP surface: the real connector's handler, plus the clock (SIM-C9, SIM-K3, D-728).

Every contract endpoint (SIM-C1..C8) is answered by `hamrah_journal_connector.server.make_handler` itself - its
paths, its query checks, its 400 / 404 / 502 / 503 bodies - over `ReplayClient`. Three things are added, none of
them on a path the journal reads:

- `GET /health` says `connector_version` suffixed `-sim` (SIM-C9), so a replay can never pass for the connector;
- `GET /sim/clock` and `POST /sim/clock` are the clock (SIM-K3). Not part of the connector's contract: the journal
  never calls them (a test holds that), the SIM instance's own transport bar does;
- every answer carries `X-Hamrah-Sim-Spread: file | constant=<points> | tape` - where the ask's spread came from
  (SIM-B4). A header, so no JSON body differs from the real connector's;
- `/sim/trade` (SIM-2b), and the mechanical player's (SIM-4, HAMRAH_SIM_SPEC.md §8): `GET /sim/player` its book's start
  and cursor, `POST /sim/player` a step or a place, `GET /sim/player/deals?from&to` its deals in `/deals`' shape. Read
  only by the SIM journal's player (`server/sim/player/`), never by a reader of the connector's contract.
"""

from __future__ import annotations

import json
from http.server import ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qs, urlparse

from hamrah_journal_connector import CONNECTOR_VERSION
from hamrah_journal_connector.build_info import COMMIT
from hamrah_journal_connector.mt5_client import MT5_CALLS, Mt5Error, TerminalAbsent
from hamrah_journal_connector.normalize import NormalizeError
from hamrah_journal_connector.server import BIND_HOST, _window, make_handler

from .clock import Anchor, Clock
from .client import ReplayClient
from .market import Market

CLOCK_PATH = "/sim/clock"
TRADE_PATH = "/sim/trade"  # the manual trade (SIM-2b, D-748): a simulator control, never the connector's contract
PLAYER_PATH = "/sim/player"  # the mechanical player's book (SIM-4, SIM-P1..P5)
PLAYER_DEALS_PATH = "/sim/player/deals"
MAX_BODY = 4096


def clock_body(clock: Clock, market: Market, offset_minutes: int) -> dict[str, Any]:
    anchor: Anchor = clock.anchor()
    t = clock.now()
    return {
        "ok": True,
        "t": t,
        "anchor": {
            "t": anchor.t, "wall_ms": anchor.wall_ms, "speed": anchor.speed,
            "playing": anchor.playing, "hide_dates": anchor.hide_dates,
        },
        "broker_offset_minutes": offset_minutes,
        "symbol": market.played_symbol,
        "spread": market.spread_label,
        "first_time": market.first_time,
        "quote": _played_quote(market, t),
        "slippage_points": market.slippage_points,
    }


def _played_quote(market: Market, t: int) -> dict[str, int] | None:
    """The played symbol's quote at T, for the transport bar (F5, D-743): the one `/quote` serves (SIM-B3)."""
    quote = market.quote(market.played_symbol, t)
    spec = market.spec(market.played_symbol)
    if quote is None or spec is None or quote.bid_scaled is None or quote.ask_scaled is None:
        return None
    return {"bid_scaled": quote.bid_scaled, "ask_scaled": quote.ask_scaled, "price_scale": 10 ** spec.digits}


def _operate(clock: Clock, market: Market, request: Any) -> str | None:
    """Apply one control; the reason it was refused, or None."""
    if not isinstance(request, dict) or not isinstance(request.get("op"), str):
        return "POST /sim/clock needs a JSON object with an op"
    op = request["op"]
    simple = {"play": clock.play, "pause": clock.pause, "step": clock.step, "next_day": clock.next_day}
    if op in simple and set(request) == {"op"}:
        simple[op]()
    elif op == "speed" and set(request) == {"op", "speed"} and type(request["speed"]) is int:
        try:
            clock.set_speed(request["speed"])
        except ValueError as exc:
            return str(exc)
    elif op == "seek" and set(request) == {"op", "t"} and type(request["t"]) is int:
        if request["t"] < market.first_time:
            return f"nothing to serve before {market.first_time}"
        if request["t"] < clock.now() and market.traded():
            return "the simulated account has traded since; its clock cannot be sent back (D-745)"
        clock.seek(request["t"])
    elif op == "hide_dates" and set(request) == {"op", "on"} and type(request["on"]) is bool:
        clock.hide_dates(request["on"])
    else:
        return f"unknown or malformed clock op: {json.dumps(request)[:200]}"
    return None


def make_replay_server(client: ReplayClient, clock: Clock, market: Market, offset_minutes: int, port: int) -> ThreadingHTTPServer:
    Base = make_handler(client)

    class ReplayHandler(Base):  # type: ignore[misc, valid-type]
        server_version = "HamrahSimReplay"
        # Kept-alive connections: the transport is not contract (SIM-C10, the JSON value is), and the contract test
        # makes 816 reads - a new connection each doubled its cost. Every body is read before any answer is sent,
        # so nothing left on a connection can be taken for the next request.
        protocol_version = "HTTP/1.1"

        def end_headers(self) -> None:
            self.send_header("X-Hamrah-Sim-Spread", market.spread_label)
            super().end_headers()

        def do_GET(self) -> None:  # noqa: N802 - http.server API
            path = urlparse(self.path).path
            if path == "/health":
                self._reply(200, {
                    "ok": True,
                    "connector_version": f"{CONNECTOR_VERSION}-sim",
                    "commit": COMMIT,
                    "allow_list": list(MT5_CALLS),
                })
            elif path == CLOCK_PATH:
                self._reply(200, clock_body(clock, market, offset_minutes))
            elif path == PLAYER_PATH:
                self._answer(client.player_state())
            elif path == PLAYER_DEALS_PATH:
                self._player_deals()
            else:
                super().do_GET()

        def _answer(self, answer: dict[str, Any]) -> None:
            if "error" in answer:
                self._reply(400, {"ok": False, "error": answer["error"]})
            else:
                self._reply(200, answer)

        def _player_deals(self) -> None:
            window = _window(parse_qs(urlparse(self.path).query))
            if window is None:
                self._reply(400, {"ok": False, "error": "GET /sim/player/deals needs ?from=<unix>&to=<unix>, whole seconds, from < to"})
                return
            try:
                self._answer(client.player_deals(*window))
            except TerminalAbsent as exc:
                self._reply(503, {"ok": False, "reason": "terminal", "error": str(exc)})
            except NormalizeError as exc:
                self._reply(502, {"ok": False, "reason": "conversion", "error": str(exc)})
            except Mt5Error as exc:
                self._reply(502, {"ok": False, "error": str(exc)})

        def do_POST(self) -> None:  # noqa: N802 - http.server API
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                length = -1
            if length < 0 or length > MAX_BODY:
                self.close_connection = True  # a body that cannot be read whole cannot be skipped either
                self._reply(400, {"ok": False, "error": f"a body of 0 to {MAX_BODY} bytes, with its Content-Length"})
                return
            body = self.rfile.read(length)
            if urlparse(self.path).path == TRADE_PATH:
                self._trade(body)
                return
            if urlparse(self.path).path == PLAYER_PATH:
                try:
                    request = json.loads(body)
                except ValueError:
                    self._reply(400, {"ok": False, "error": "POST /sim/player needs a JSON body"})
                    return
                self._answer(client.player_op(request))
                return
            if urlparse(self.path).path != CLOCK_PATH:
                self._reply(404, {"ok": False, "error": f"unknown path {urlparse(self.path).path}"})
                return
            try:
                request = json.loads(body)
            except ValueError:
                self._reply(400, {"ok": False, "error": "POST /sim/clock needs a JSON body"})
                return
            refused = _operate(clock, market, request)
            if refused is not None:
                self._reply(400, {"ok": False, "error": refused})
                return
            client.settle()
            self._reply(200, clock_body(clock, market, offset_minutes))

        def _trade(self, body: bytes) -> None:
            try:
                request = json.loads(body)
            except ValueError:
                self._reply(400, {"ok": False, "error": "POST /sim/trade needs a JSON body"})
                return
            answer = client.trade(request)
            if "error" in answer:
                self._reply(400, {"ok": False, "error": answer["error"]})
                return
            self._reply(200, answer)

    return ThreadingHTTPServer((BIND_HOST, port), ReplayHandler)
