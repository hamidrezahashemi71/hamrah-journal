"""A controllable stand-in for the MetaTrader5 package (ported from HAMRAH's
conftest). It has the read calls the connector may make and nothing else: no
order function exists on it, so a connector that tried one would fail here
before the guard even ran."""

from __future__ import annotations

import types
from collections import namedtuple
from typing import Any

TerminalInfo = namedtuple("TerminalInfo", "name build connected")
AccountInfo = namedtuple("AccountInfo", "login trade_mode company server currency balance")
SymbolInfo = namedtuple("SymbolInfo", "name digits")
TradeOrder = namedtuple(
    "TradeOrder",
    "ticket symbol type volume_initial volume_current price_open price_stoplimit sl tp",
)
TradePosition = namedtuple("TradePosition", "ticket symbol type volume price_open sl tp profit")


def make() -> types.ModuleType:
    fake: Any = types.ModuleType("fake_metatrader5")
    fake.calls = []

    def record(name: str, value: Any) -> Any:
        fake.calls.append(name)
        return value

    def initialize(*args: Any, **kwargs: Any) -> bool:
        fake.calls.append(("initialize", args, kwargs))
        return fake.initialize_result

    fake.initialize = initialize
    fake.shutdown = lambda: record("shutdown", None)
    fake.last_error = lambda: (-1, "fake error")
    fake.terminal_info = lambda: record("terminal_info", fake.terminal_result)
    fake.account_info = lambda: record("account_info", fake.account_result)
    fake.orders_get = lambda: record("orders_get", fake.orders_result)
    fake.positions_get = lambda: record("positions_get", fake.positions_result)
    fake.symbol_info = lambda symbol: record("symbol_info", fake.symbols.get(symbol))
    reset(fake)
    return fake


def reset(fake: Any) -> None:
    fake.calls.clear()
    fake.initialize_result = True
    fake.terminal_result = TerminalInfo("MetaTrader 5", 6182, True)
    fake.account_result = AccountInfo(12345678, 0, "Alpari", "Alpari-MT5-Demo", "USD", 10000.0)
    fake.orders_result = ()
    fake.positions_result = ()
    fake.symbols = {"XAUUSD": SymbolInfo("XAUUSD", 2), "EURUSD": SymbolInfo("EURUSD", 5)}


FAKE = make()
