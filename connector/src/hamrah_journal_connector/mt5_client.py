"""The only module that touches the MetaTrader5 package.

Ported from HAMRAH's connector, with two of its rules deliberately dropped
(owner's rulings, day 16):

- no demo gate: the journal's safety property is read-only (D-236), and the
  account type is reported for the page to show instead (D-238);
- no credentials: initialize() is called with NO arguments and attaches to the
  terminal already running and logged in on this machine. Nothing is stored
  (D-239). It is only called once terminal_process says a terminal is running,
  because with no arguments it would otherwise start one.

Every call here is on the read-only allow-list (shared/connector-guard.ts).
symbol_info returns every field of a symbol; this module reads the eleven named in
`_read_specification` below and nothing else from it. That is a discipline of
this file, not something the guard can see (D-237) - the guard allows calls,
not fields.

**Every field is read by ATTRIBUTE, never by a name in a string** (day 19).
That is not a style choice. R5 refuses a string containing any of four
fragments an order function's name could be assembled from, and R4 refuses
dynamic attribute lookup outright - so a field list written as strings and
indexed is a guard violation waiting for the first field name that happens to
contain one of them. Every name below was run through the real guard before
this was written, as an attribute and as a wire key.

`account.login` rides along from the `account_info()` call the specification
already makes, because the journal records WHICH terminal confirmed a row
(migration 0010). Note the wire key is `account_login`, not `login`: a bare
string "login" names an MT5 function and R5 refuses it. Day 16 found that one
the hard way. `account.server` rides along from that same call since INSTR-1
(2026-10-12), as the wire key `server`: an instrument's definition is per
journal account, and the server is half of which account that is.

This paragraph is itself the evidence: its first draft spelled those four
fragments out, and the guard refused this file for the docstring alone. The
fix was to reword the prose. Widening a rule to fit code it refused is the one
move D-240 rules out.
"""

from __future__ import annotations

import os
import threading
import time
from pathlib import Path
from typing import Any, Callable, Mapping, Sequence

import MetaTrader5 as mt5

from .bars import M1, normalize_bars
from .day_orders import day_orders
from .deals import convert_deals, normalize_clock, normalize_opening_order, split_deals
from .live import live_account, live_position
from .normalize import (
    normalize_account,
    normalize_order,
    normalize_position,
    normalize_specification,
    normalize_terminal,
)
from .quote import normalize_quote
from .stop_files import recorder_files, recorder_folder, terminal_log
from .terminal_process import ProcessCheckFailed, terminal_running


# Every MetaTrader5 function this module calls, as `/health` reports it (D-308).
# It must equal `MT5_ALLOWED` in shared/connector-guard.ts AND the set of
# `mt5.<name>` calls in this file - `connector-allow-list.test.ts` reads both, so
# the list a running process reports cannot drift from what it can actually call.
MT5_CALLS: tuple[str, ...] = (
    "initialize", "shutdown", "terminal_info", "account_info", "last_error",
    "orders_get", "positions_get", "symbol_info", "history_deals_get", "history_orders_get",
    "copy_rates_range",
)


class Mt5Error(RuntimeError):
    """The terminal answered, but not with something this connector can use."""


class TerminalAbsent(RuntimeError):
    """No terminal to read: a normal state, not a fault (PHASE2_MT5_FILL_SPEC.md section 9)."""


# How long to wait before re-reading a quote to see whether it has moved (day 21).
#
# `symbol_info` reports the last quote to the whole second and there is no
# millisecond field on it, so a gap shorter than this cannot tell a live market
# from a closed one - measured: eight reads with no wait returned the same second,
# and a 250 ms gap advanced once and then stood still for three more. 1.5 s is a
# human pressing a button, and the journal gives this read a longer deadline than
# the snapshot's for exactly that reason.
QUOTE_ADVANCE_WAIT_SECONDS = 1.5


class Mt5Client:
    def __init__(
        self,
        is_terminal_running: Callable[[], bool] = terminal_running,
        sleep: Callable[[float], None] = time.sleep,
        host_unix_ms: Callable[[], int] = lambda: int(time.time() * 1000),
    ) -> None:
        self._is_terminal_running = is_terminal_running
        self._sleep = sleep
        self._host_unix_ms = host_unix_ms
        self._attached = False
        # The MetaTrader5 package is not documented as thread-safe; the server is threaded.
        self._lock = threading.Lock()

    def snapshot(self) -> dict[str, Any]:
        with self._lock:
            self._attach()
            try:
                return self._read()
            except TerminalAbsent:
                self._detach()
                raise

    def specification(self, symbol: str) -> dict[str, Any]:
        """One symbol's contract specification (day 19).

        Goes through the same _attach() as the snapshot, so terminal_process is
        asked before initialize() here too (D-239). A page that reads a
        specification must no more be able to start a trading terminal than one
        that reads orders.
        """
        with self._lock:
            self._attach()
            try:
                return self._read_specification(symbol)
            except TerminalAbsent:
                self._detach()
                raise

    def quote(self, symbol: str) -> dict[str, Any]:
        """One symbol's last Bid and Ask, with the time of that quote (PLAN-1).

        The same `symbol_info` the specification is read from - no function this
        connector did not already call - through the same lock and the same
        `_attach()`, so `terminal_process` is asked before `initialize()` here
        too (D-239). The account is read inside the lock with the quote, so a
        quote cannot be reported beside a login it was not read from (D-260).
        """
        with self._lock:
            self._attach()
            try:
                return self._read_quote(symbol)
            except TerminalAbsent:
                self._detach()
                raise

    def deals(self, unix_from: int, unix_to: int, clock_symbol: str | None = None) -> dict[str, Any]:
        """The executed deals in a window, with the clock samples (day 21).

        **The bounds are integers, and that is load-bearing.** Measured on his
        terminal: `history_deals_get` given a naive `datetime` reads it in the
        HOST's time zone, so asking for "11:35 to 11:36" found nothing while the
        deal it was looking for carries that very wall clock on the broker's side.
        Integers are compared against the stamp itself, with nothing in between.

        Same lock and same `_attach()` as `snapshot()`, so `terminal_process` is
        asked before `initialize()` here too (D-239), and the account is read
        inside the lock with the deals so that a login cannot be checked against
        one set of rows and reported beside another (D-260's rule, one layer on).
        """
        with self._lock:
            self._attach()
            try:
                return self._read_deals(int(unix_from), int(unix_to), clock_symbol)
            except TerminalAbsent:
                self._detach()
                raise

    def bars(self, symbol: str, unix_from: int, unix_to: int, ohlc: bool = False) -> dict[str, Any]:
        """One symbol's M1 bars in a window (EXIT-PRICE part 2, D-474).

        With `ohlc`, each bar also carries its opening and closing price - the SP2L
        detector's and the 09:30 context's read (SIG-A, D-852). The same call, the
        same bars; only what is taken from each row differs.

        The journal reads them once, after a position's last exit, to find the
        furthest price for and against it. Integer bounds on the broker's clock,
        for `deals()`'s reason; **how this function reads an integer bound has
        not been measured on his terminal**, so the journal refuses any answer
        holding a bar outside the window it asked for rather than trusting it.

        Same lock and same `_attach()` as every other read (D-239).
        """
        with self._lock:
            self._attach()
            try:
                return self._read_bars(symbol, int(unix_from), int(unix_to), ohlc)
            except TerminalAbsent:
                self._detach()
                raise

    def live(self) -> dict[str, Any]:
        """The account's balance and equity and its open positions, for the live risk guard (5L-A).

        Same lock and same `_attach()` as `snapshot()`, so `terminal_process` is
        asked before `initialize()` here too (D-239): a guard that polls must no
        more be able to start a trading terminal than a page that reads orders.
        The account is read inside the lock with the positions, so an equity can
        never be reported beside another account's positions (D-260's rule).
        """
        with self._lock:
            self._attach()
            try:
                return self._read_live()
            except TerminalAbsent:
                self._detach()
                raise

    def recorder_events(self, account: int) -> dict[str, Any]:
        """The recorder's event files for one account (day 23C, D-371).

        No MetaTrader call and no lock: the folder is fixed, and the terminal need
        not be running for what the EA already wrote to be read.
        """
        return recorder_files(recorder_folder(os.environ), account)

    def terminal_log(self, account: int, date: str) -> dict[str, Any]:
        """One local day of the terminal's own log, for the days before the recorder (D-320, D-371).

        The log is in this terminal's data folder, which only `terminal_info()` names
        - read under the same lock and `_attach()` as every other read (D-239).
        """
        with self._lock:
            self._attach()
            terminal = mt5.terminal_info()
            if terminal is None:
                self._detach()
                raise TerminalAbsent(f"the terminal is not logged in: {mt5.last_error()!r}")
            data_path = str(terminal.data_path)
        return terminal_log(Path(data_path) / "logs", account, date)

    def _attach(self) -> None:
        try:
            running = self._is_terminal_running()
        except ProcessCheckFailed as exc:
            # Unknown is not absent, and it is not permission to initialize() either.
            raise Mt5Error(str(exc)) from exc
        if not running:
            self._detach()
            raise TerminalAbsent("the MetaTrader 5 terminal is not running")
        if self._attached:
            return
        if not mt5.initialize():
            raise TerminalAbsent(f"the terminal did not accept a connection: {mt5.last_error()!r}")
        self._attached = True

    def _detach(self) -> None:
        if self._attached:
            mt5.shutdown()
            self._attached = False

    def _read(self) -> dict[str, Any]:
        terminal = mt5.terminal_info()
        account = mt5.account_info()
        if terminal is None or account is None:
            raise TerminalAbsent(f"the terminal is not logged in: {mt5.last_error()!r}")
        if not terminal.connected:
            raise TerminalAbsent("the terminal is not connected to its broker")

        orders = mt5.orders_get()
        positions = mt5.positions_get()
        if orders is None or positions is None:
            raise Mt5Error(f"orders or positions could not be read: {mt5.last_error()!r}")

        digits: dict[str, int] = {}
        return {
            "terminal": normalize_terminal(terminal._asdict()),
            "account": normalize_account(account),
            "orders": [
                normalize_order(row, self._digits(row["symbol"], digits))
                for row in sorted((item._asdict() for item in orders), key=lambda r: r["ticket"])
            ],
            "positions": [
                normalize_position(row, self._digits(row["symbol"], digits))
                for row in sorted((item._asdict() for item in positions), key=lambda r: r["ticket"])
            ],
        }

    def _read_live(self) -> dict[str, Any]:
        terminal = mt5.terminal_info()
        account = mt5.account_info()
        if terminal is None or account is None:
            raise TerminalAbsent(f"the terminal is not logged in: {mt5.last_error()!r}")
        if not terminal.connected:
            # A disconnected terminal still answers, with figures frozen at the last quote.
            raise TerminalAbsent("the terminal is not connected to its broker")

        positions = mt5.positions_get()
        if positions is None:
            raise Mt5Error(f"positions could not be read: {mt5.last_error()!r}")

        digits: dict[str, int] = {}
        return {
            "account": live_account(account),
            "positions": [
                live_position(row, self._digits(row["symbol"], digits))
                for row in sorted((item._asdict() for item in positions), key=lambda r: r["ticket"])
            ],
        }

    def _read_specification(self, symbol: str) -> dict[str, Any]:
        account = mt5.account_info()
        if account is None:
            raise TerminalAbsent(f"the terminal is not logged in: {mt5.last_error()!r}")

        info = mt5.symbol_info(symbol)
        if info is None:
            raise Mt5Error(f"symbol_info({symbol!r}) unavailable: {mt5.last_error()!r}")

        # Read by attribute, one name at a time - see the module docstring.
        raw = {
            "symbol": info.name,
            "digits": info.digits,
            "trade_contract_size": info.trade_contract_size,
            "trade_tick_size": info.trade_tick_size,
            "trade_tick_value": info.trade_tick_value,
            "trade_tick_value_profit": info.trade_tick_value_profit,
            "trade_tick_value_loss": info.trade_tick_value_loss,
            "volume_min": info.volume_min,
            "volume_step": info.volume_step,
            # Read since INSTR-1 (owner's ruling, 2026-10-12). Until then it was
            # deliberately left out as a number with no consumer; the sizing panel
            # now shows the broker's largest volume. It is shown, never enforced:
            # nothing sizes a position above what he types, and nothing stops him.
            "volume_max": info.volume_max,
            "currency_profit": info.currency_profit,
        }
        # The server rides along from the SAME `account_info()` call as the currency
        # and the login, so it cannot name a server other than the one these figures
        # came from. Passed as it was read: whether it is usable is a conversion's
        # question, and `normalize_specification` refuses a blank one.
        return normalize_specification(raw, str(account.currency), int(account.login), account.server)

    def _read_quote(self, symbol: str) -> dict[str, Any]:
        account = mt5.account_info()
        if account is None:
            raise TerminalAbsent(f"the terminal is not logged in: {mt5.last_error()!r}")

        info = mt5.symbol_info(symbol)
        if info is None:
            raise Mt5Error(f"symbol_info({symbol!r}) unavailable: {mt5.last_error()!r}")

        # Read by attribute, one name at a time - see the module docstring.
        raw = {"symbol": info.name, "digits": info.digits, "bid": info.bid, "ask": info.ask, "time": info.time}
        return normalize_quote(raw, int(account.login), account.server)

    def _read_deals(self, unix_from: int, unix_to: int, clock_symbol: str | None = None) -> dict[str, Any]:
        account = mt5.account_info()
        if account is None:
            raise TerminalAbsent(f"the terminal is not logged in: {mt5.last_error()!r}")

        rows = mt5.history_deals_get(unix_from, unix_to)
        if rows is None:
            raise Mt5Error(f"the deal history could not be read: {mt5.last_error()!r}")

        ordered = sorted((item._asdict() for item in rows), key=lambda r: (r["time_msc"], r["ticket"]))
        kept, balance_deals = split_deals(ordered)

        # One `symbol_info` per symbol, eagerly and in a fixed order, because this
        # read wants two things from it: the scale, and the quote time that the
        # clock is measured from. Reading it lazily per row would scatter the host
        # clock readings across the whole conversion instead of taking them
        # together, which is the one thing that makes several symbols agreeing
        # worth anything.
        digits: dict[str, int] = {}
        samples: list[dict[str, Any]] = []
        for symbol in sorted({str(row["symbol"]) for row in kept}):
            host_unix_ms = self._host_unix_ms()
            info = self._symbol(symbol)
            digits[symbol] = int(info.digits)
            samples.append({"symbol": symbol, "quote_time": int(info.time), "host_unix_ms": host_unix_ms})

        # **No deal, so nothing to measure the clock from** (WRAP-3-LIVE item 4, D-764): a fresh account would never
        # get a broker clock, and no rule could judge until its first fill. The journal names one symbol - its newest
        # card's - sampled ONLY when no deal gave one, so the no-widening rule below (`_opening_orders`) still holds.
        # A name the terminal cannot describe samples nothing: the clock stays unmeasured, as before; never an error.
        if not samples and clock_symbol:
            host_unix_ms = self._host_unix_ms()
            info = mt5.symbol_info(clock_symbol)
            if info is not None:
                samples.append({"symbol": clock_symbol, "quote_time": int(info.time), "host_unix_ms": host_unix_ms})

        recheck: dict[str, Any] | None = None
        if samples:
            self._sleep(QUOTE_ADVANCE_WAIT_SECONDS)
            symbol = str(samples[0]["symbol"])
            host_unix_ms = self._host_unix_ms()
            if symbol == clock_symbol and not digits:
                # The named symbol may stop being describable between its two reads: then nothing was measured, as
                # with a name it never knew - the read is the deals', never failed by the clock's sample.
                again = mt5.symbol_info(symbol)
                if again is None:
                    samples = []
                else:
                    recheck = {"symbol": symbol, "quote_time": int(again.time), "host_unix_ms": host_unix_ms}
            else:
                info = self._symbol(symbol)
                recheck = {"symbol": symbol, "quote_time": int(info.time), "host_unix_ms": host_unix_ms}

        # One windowed order read serves both the opening orders (21C) and the
        # day's orders (23A). Taken after the clock's recheck, so any `symbol_info`
        # a cancelled order's symbol needs cannot land between the samples. The
        # active list is read FIRST: an order finishing between the two calls then
        # appears in both (kept once, as history) rather than in neither.
        active = mt5.orders_get()
        history = mt5.history_orders_get(unix_from, unix_to)
        if history is None or active is None:
            raise Mt5Error(f"the order history could not be read: {mt5.last_error()!r}")
        # Whether the terminal held its broker while it read those orders (EXEC-SENT-1, D-1101): asked AFTER them, so a
        # terminal that reconnected in between cannot vouch for a list it read disconnected. **Reported, never refused**:
        # unlike `_read`, a refusal here would fail the guard's whole deals read for a minute (scope-warden's cut (a)).
        terminal = mt5.terminal_info()
        connected = terminal is not None and bool(terminal.connected)
        history_rows = [item._asdict() for item in history]
        finished = {int(row["ticket"]) for row in history_rows}
        still_active = [item._asdict() for item in active if int(item.ticket) not in finished]
        orders, orders_refused = day_orders([*history_rows, *still_active], digits, self._digits_or_none)

        deals, deals_refused = convert_deals(kept, digits)
        return {
            "account": normalize_account(account),
            "deals": deals,
            "deals_refused": deals_refused,
            "opening_orders": self._opening_orders(history_rows, kept, digits),
            "orders": orders,
            "orders_refused": orders_refused,
            "connected": connected,
            "balance_deals": balance_deals,
            # Addendum B's stamps, unchanged on the wire: derived from the rows above, never read twice.
            "balance_deal_times": [row["broker_time_unix"] for row in balance_deals],
            "clock": normalize_clock(samples, recheck),
        }

    def _read_bars(self, symbol: str, unix_from: int, unix_to: int, ohlc: bool = False) -> dict[str, Any]:
        if mt5.account_info() is None:
            raise TerminalAbsent(f"the terminal is not logged in: {mt5.last_error()!r}")
        digits = int(self._symbol(symbol).digits)
        rows = mt5.copy_rates_range(symbol, M1, unix_from, unix_to)
        if rows is None:
            raise Mt5Error(f"the bars of {symbol!r} could not be read: {mt5.last_error()!r}")
        return normalize_bars(symbol, rows, digits, ohlc)

    def _digits_or_none(self, symbol: str) -> int | None:
        """A symbol's scale, or None when the terminal cannot describe it (23A)."""
        info = mt5.symbol_info(symbol)
        return None if info is None else int(info.digits)

    def _opening_orders(
        self,
        history_rows: Sequence[Mapping[str, Any]],
        kept: Sequence[Mapping[str, Any]],
        digits: Mapping[str, int],
    ) -> list[dict[str, Any]]:
        """The stop and target carried by the orders that opened these deals (21C).

        **One windowed call, not one per deal.** The bounds are the same integers
        the deals were read with - D-282's measurement applies unchanged, because
        this is the same function family reading the same clock - and it is made
        inside the caller's lock, so the orders cannot belong to a different read
        than the deals they are paired with (D-260's rule, one layer on).

        **Which time the window filters on, said rather than assumed**
        (`data-integrity-reviewer`, 21C): `history_orders_get` selects on when an
        order was *done*, and an opening order is done at the instant its deal
        was executed - the same stamp, to the second. So a pending order placed
        days before the window is still found when it filled inside it, and the
        window being a day wider on each side (D-282) covers the edges. If that
        is ever wrong on some server, the failure is an absence: the stop box
        opens empty and the fill is still offered, never a stop from the wrong
        order.

        **The symbol set is NOT widened, and that is load-bearing.** The clock is
        measured from one quote per symbol in the read and every one of them has to
        agree; adding a cancelled order's symbol - whose market may have been shut
        for hours - could turn a measurable clock into `symbols-disagree` and cost
        him the instant on every row. So `digits` is taken as it stands and only
        the opening orders of the deals already kept are converted.

        **The day sync widens the order list, not this filter** (23A): `_day_orders`
        reads the same rows with its own symbol handling, and the call is made once,
        by the caller, for both. An order the
        terminal does not return is simply absent: the fill is still offered and the
        stop box opens empty, exactly as an unmeasurable clock loses the derived
        instant and nothing else.
        """
        wanted = {int(row["order"]) for row in kept}
        symbols = {int(row["order"]): str(row["symbol"]) for row in kept}
        found = [row for row in history_rows if int(row["ticket"]) in wanted]
        return [
            normalize_opening_order(row, symbols[int(row["ticket"])], digits[symbols[int(row["ticket"])]])
            for row in sorted(found, key=lambda r: int(r["ticket"]))
        ]

    def _symbol(self, symbol: str) -> Any:
        info = mt5.symbol_info(symbol)
        if info is None:
            raise Mt5Error(f"symbol_info({symbol!r}) unavailable: {mt5.last_error()!r}")
        return info

    def _digits(self, symbol: str, known: dict[str, int]) -> int:
        # Read per snapshot rather than cached for the process: a broker can
        # change a symbol's specification, and a stale scale is a wrong price.
        if symbol not in known:
            info = mt5.symbol_info(symbol)
            if info is None:
                raise Mt5Error(f"symbol_info({symbol!r}) unavailable: {mt5.last_error()!r}")
            known[symbol] = int(info.digits)
        return known[symbol]
