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
symbol_info returns every field of a symbol; this module reads `digits` and
nothing else from it. That is a discipline of this file, not something the
guard can see (D-237).
"""

from __future__ import annotations

import threading
from typing import Any, Callable

import MetaTrader5 as mt5

from .normalize import (
    normalize_account,
    normalize_order,
    normalize_position,
    normalize_terminal,
)
from .terminal_process import ProcessCheckFailed, terminal_running


class Mt5Error(RuntimeError):
    """The terminal answered, but not with something this connector can use."""


class TerminalAbsent(RuntimeError):
    """No terminal to read: a normal state, not a fault (PHASE2_MT5_FILL_SPEC.md section 9)."""


class Mt5Client:
    def __init__(self, is_terminal_running: Callable[[], bool] = terminal_running) -> None:
        self._is_terminal_running = is_terminal_running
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

    def _digits(self, symbol: str, known: dict[str, int]) -> int:
        # Read per snapshot rather than cached for the process: a broker can
        # change a symbol's specification, and a stale scale is a wrong price.
        if symbol not in known:
            info = mt5.symbol_info(symbol)
            if info is None:
                raise Mt5Error(f"symbol_info({symbol!r}) unavailable: {mt5.last_error()!r}")
            known[symbol] = int(info.digits)
        return known[symbol]
