"""The played day with an account that trades in it (SIM-2, D-744..D-746): the bar file's market, the book, the fill
engine and the EA's double, brought to the clock together.

`advance(t)` is the one thing that moves it, called by `ReplayClient` under its lock before every answer and every
pass of the recorder loop - so an answer at T sees the book exactly as it stood at T, never later (SIM-L3, SIM-L4):

1. new requests are taken from the exec folder (`executor.py`);
2. every bar that closed since the last advance is applied in order (`fills.py`), each request placed before the
   first bar after it was written - at its `created_broker`, bounded by the last advance and by T - so an order
   meets every bar from its own minute on, however far one advance reaches (a jump to the next day plays through);
3. what is left is placed at T, orders expired by T are answered, and the heartbeat written.

The world never moves back: a book that has traded refuses a clock sent earlier (`traded`, `surface.py`) - the
mechanical player's included (SIM-4, `player.py`), whose book the clock never moves: only the journal's player steps it.

The terminal reads the account's book; while `reading_player()` is open (only `/sim/player/deals`, under the client's
lock) it reads the player's instead, so the connector's own code serialises the player's deals and nothing of the player
reaches any answer of the account's.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from .bar_file import BarSeries
from .book import CANCELED, Book
from .ea_files import Ack, order_ack
from .ea_rules import RETCODE_DONE, Config, State, Symbol, broker_text, check_cancel, check_place
from .executor import ExecFolder, Taken
from .fills import Happened, against, apply_bar, expire_until
from .market import MINUTE, AccountState, BarFileMarket, Quote, SymbolSpec, TerminalState, WireBar
from .player import WITHIN, Player

HEADER = "#hamrah-events v1"
EOL = "\r\n"


class SimWorld:
    def __init__(self, market: BarFileMarket, series: BarSeries, exec_folder: ExecFolder | None, limits: dict[str, int], slippage_points: int, start: int, start_index: int = 0) -> None:
        spec = market.spec(market.played_symbol)
        assert spec is not None
        self._market = market
        self._series = series
        self._spec = spec
        self._exec = exec_folder
        self._limits = limits
        self.slippage_points = slippage_points
        account = market.account(start)
        self._account = account
        self.book = Book(spec.name, spec.digits, spec.value_per_unit_minor, account.balance_minor)
        self.book.number_from(start_index)
        self.player = Player(spec, account.balance_minor, account.number + WITHIN, series, self._spread, slippage_points, start, start_index)
        self._reading = self.book
        self._at = start
        self._last_bar = start - MINUTE  # the bar forming at the start is the first one played
        self.played_symbol = market.played_symbol
        self.spread_label = market.spread_label
        self.first_time = market.first_time
        for request_id in exec_folder.recover() if exec_folder is not None else []:
            exec_folder.answer(Ack(id=request_id, status="REMOVED", at_broker=start))

    # --- the market, unchanged -------------------------------------------------------------------------------------
    def terminal(self, t: int) -> TerminalState:
        return self._market.terminal(t)

    def spec(self, name: str) -> SymbolSpec | None:
        return self._market.spec(name)

    def quote(self, name: str, t: int) -> Quote | None:
        return self._market.quote(name, t)

    def bars(self, name: str, unix_from: int, unix_to: int, t: int) -> list[WireBar]:
        return self._market.bars(name, unix_from, unix_to, t)

    def is_live(self, name: str, t: int) -> bool:
        return self._market.is_live(name, t)

    def next_bar_after(self, t: int) -> int | None:
        return self._market.next_bar_after(t)

    def first_bar_from(self, t: int) -> int | None:
        return self._market.first_bar_from(t)

    # --- the account -----------------------------------------------------------------------------------------------
    def _quote(self, t: int) -> tuple[int | None, int | None]:
        quote = self._market.quote(self._spec.name, t)
        return (None, None) if quote is None else (quote.bid_scaled, quote.ask_scaled)

    def account(self, t: int) -> AccountState:
        bid, ask = self._quote(t)
        book = self._reading
        balance = book.balance_minor
        number = self.player.login if book is self.player.book else self._account.number
        return AccountState(
            number=number, company=self._account.company, server=self._account.server, currency=self._account.currency,
            trade_mode=self._account.trade_mode, balance_minor=balance, equity_minor=balance + book.floating_minor(bid, ask),
        )

    def position_profit(self, ticket: int, t: int) -> int:
        bid, ask = self._quote(t)
        position = self._reading.positions[ticket]
        mark = bid if position.buy else ask
        return 0 if mark is None else self._reading.profit_of(position.buy, position.price, mark, position.lots)

    def traded(self) -> bool:
        return not self.book.empty() or not self.player.book.empty()

    @contextmanager
    def reading_player(self) -> Iterator[None]:
        """The terminal reads the player's book for one answer (`/sim/player/deals`), then the account's again."""
        self._reading = self.player.book
        try:
            yield
        finally:
            self._reading = self.book

    def recorder_files(self, t: int) -> dict[str, str]:
        days: dict[str, list[str]] = defaultdict(list)
        for event in self.book.events:
            days[broker_text(event.time_msc // 1000)[:10].replace("-", "")].append(self.book.event_line(event, self._account.number))
        return {f"events-{self._account.number}-{day}.csv": EOL.join([HEADER, *lines]) + EOL for day, lines in days.items()}

    # --- the clock moves it ----------------------------------------------------------------------------------------
    def advance(self, t: int) -> None:
        restarted = t < self._at
        if restarted:
            if self.traded():
                return  # refused before it can happen (`traded`, surface.py)
            # A day not traded yet, sent back: it is played again from there - bars, requests and heartbeat at the new
            # T, never waiting for the old one (data-integrity-reviewer, SIM-2a); the player's book with it (SIM-P2).
            self._last_bar = t - MINUTE
            self._at = t
            self.player.rewind(t)
        waiting = self._exec.new_requests() if self._exec is not None else []
        cursor = self._at
        for bar in self._series.between(self._last_bar + 1, t - MINUTE):
            due = [one for one in waiting if one.request is None or one.created <= bar.time]
            waiting = [one for one in waiting if one not in due]
            for one in due:
                self._handle(one, min(max(one.created, cursor), bar.time))
            self._answer(apply_bar(self.book, bar, self._spread(bar.spread), self.slippage_points))
            self._last_bar = bar.time
            cursor = bar.time
        for one in waiting:
            self._handle(one, min(max(one.created, cursor), t))
        # Expired only up to the last closed bar's end: an order expiring inside the bar still forming may yet meet it,
        # as `apply_bar` lets it - whenever the pass happens to run (data-integrity-reviewer, SIM-2a).
        self._answer(expire_until(self.book, min(t, self._last_bar + MINUTE)))
        if self._exec is not None:
            if self._exec.killed() and self.book.pendings:
                self._remove_all(t, "")
            self._exec.beat(t, enabled=not self._exec.killed(), force=restarted)
        self._at = t

    def _spread(self, spread: int | None) -> int:
        return spread if spread is not None else self._market.fallback_spread

    def _answer(self, happened: list[Happened]) -> None:
        for one in happened:
            if one.request_id is None or one.kind == "CLOSED":
                continue  # a manual trade has no request; a close is never answered (the EA never touches a position)
            if one.kind == "FILLED":
                self._exec.answer(Ack(id=one.request_id, status="FILLED", at_broker=one.at, order=str(one.order), position=str(one.position)))
            else:
                self._exec.answer(Ack(id=one.request_id, status="EXPIRED", at_broker=one.at))

    def _config(self) -> Config:
        return Config(
            token=self._exec.token(), login=self._account.number, enabled=True,
            max_lots_hundredths=self._limits["max_lots_hundredths"], max_risk_bp=self._limits["max_risk_bp"],
            max_pendings=self._limits["max_pendings"],
        )

    def _handle(self, one: Taken, at: int) -> None:
        if one.request is None:
            self._exec.answer(Ack(id=one.id, status="REFUSED", at_broker=at, reason="BAD_FILE"))
            return
        r = one.request
        bid, ask = self._quote(at)
        equity = self.book.balance_minor + self.book.floating_minor(bid, ask)
        state = State(now=at, age_seconds=one.age_seconds, own_pendings=len(self.book.pendings), killed=self._exec.killed(),
                      already_processed=False, bid=bid, ask=ask, equity_minor=equity)
        cfg = self._config()
        if r.op != "PLACE":
            refused = check_cancel(r, cfg, state)
            if refused:
                self._exec.answer(Ack(id=one.id, status="REFUSED", at_broker=at, reason=refused))
            elif r.op == "CANCEL_ALL":
                self._remove_all(at, one.id)
            else:
                self._cancel(r.target, one.id, at)
            return
        symbol = Symbol(self._spec.name, self._spec.digits, self._spec.value_per_unit_minor, self._spec.lot_step, self._spec.min_lot, self._spec.max_lot)
        code, order = check_place(r, cfg, state, symbol)
        if code or order is None:
            self._exec.answer(Ack(id=one.id, status="REFUSED", at_broker=at, reason=code))
            return
        pending = self.book.place(one.id, r.side == "BUY", order.type_name, order.price, order.sl, order.tp, order.lots_hundredths, at, order.expiry)
        self._exec.answer(order_ack(one.id, "PLACED", at, order, self._spec.digits, RETCODE_DONE, ticket=str(pending.ticket)))

    def _cancel(self, target: str, cancel_id: str, at: int) -> None:
        """CANCEL: its target REMOVED on the target's id, then the cancel answered REMOVED on its own (the EA's `Cancel`)."""
        code = ""
        for pending in list(self.book.pendings.values()):
            if pending.request_id == target:
                self.book.finish(pending, CANCELED, at)
                self._exec.answer(Ack(id=target, status="REMOVED", at_broker=at, code=str(RETCODE_DONE)))
                code = str(RETCODE_DONE)
        self._exec.answer(Ack(id=cancel_id, status="REMOVED", at_broker=at, code=code))

    def _remove_all(self, at: int, cancel_id: str) -> None:
        """CANCEL_ALL and KILL: every own pending order REMOVED on its id; a CANCEL_ALL then answered on its own."""
        code = ""
        for pending in sorted(self.book.pendings.values(), key=lambda p: p.ticket):
            self.book.finish(pending, CANCELED, at)
            self._exec.answer(Ack(id=pending.request_id, status="REMOVED", at_broker=at, code=str(RETCODE_DONE)))
            code = str(RETCODE_DONE)
        if cancel_id:
            self._exec.answer(Ack(id=cancel_id, status="REMOVED", at_broker=at, code=code))

    # --- the manual trade (SIM-2b, D-748) ----------------------------------------------------------------------------
    def trade(self, t: int, request: Any) -> dict[str, Any]:
        """«معاملهٔ دستی»: a market BUY at T's ask or SELL at its bid, moved by the slippage against him, with the stop
        and target he gave (0 = none). No request file and no EA: the journal sees a position the executor never
        filled - «دستی», as a trade he placed by hand in MetaTrader is. Refused, with its reason, as a terminal would."""
        keys = {"side", "lots_hundredths", "sl_scaled", "tp_scaled"}
        if not isinstance(request, dict) or set(request) != keys or request["side"] not in ("BUY", "SELL") \
                or any(type(request[key]) is not int or request[key] < 0 for key in keys - {"side"}):
            return {"error": f"a manual trade is exactly {sorted(keys)}: side BUY or SELL, whole numbers 0 or more"}
        spec = self._spec
        lots, sl, tp = request["lots_hundredths"], request["sl_scaled"], request["tp_scaled"]
        if lots < spec.min_lot or lots > spec.max_lot or lots % spec.lot_step != 0:
            return {"error": f"{lots} hundredths is not a volume {spec.name} takes (min {spec.min_lot}, max {spec.max_lot}, step {spec.lot_step})"}
        bid, ask = self._quote(t)
        if bid is None or ask is None or not self._market.is_live(spec.name, t):
            return {"error": "the market is closed at this minute: no bar is forming"}
        buy = request["side"] == "BUY"
        price = against(buy, ask if buy else bid, self.slippage_points)
        # Judged where they will trigger, as a terminal judges them: a BUY closes on the bid, a SELL on the ask - a level
        # inside the spread would be hit at once (data-integrity-reviewer, SIM-2b).
        mark = bid if buy else ask
        if sl != 0 and (sl >= mark if buy else sl <= mark):
            return {"error": "the stop is on the wrong side of the price"}
        if tp != 0 and (tp <= mark if buy else tp >= mark):
            return {"error": "the target is on the wrong side of the price"}
        position = self.book.market(buy, lots, price, sl, tp, t)
        return {"ok": True, "position": position.ticket, "price_scaled": price}

    # --- what the terminal reads -----------------------------------------------------------------------------------
    def rows(self) -> dict[str, Any]:
        book = self._reading
        return {"pendings": list(book.pendings.values()), "positions": list(book.positions.values()),
                "deals": list(book.deals), "history": list(book.history)}

    # --- the mechanical player (SIM-4, SIM-P1..P5) ---------------------------------------------------------------------
    def player_state(self, t: int) -> dict[str, Any]:
        return self.player.state(t)

    def player_op(self, t: int, request: Any) -> dict[str, Any]:
        return self.player.operate(t, request)
