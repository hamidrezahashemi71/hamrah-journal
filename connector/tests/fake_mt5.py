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
SymbolInfo = namedtuple(
    "SymbolInfo",
    "name digits trade_contract_size trade_tick_size trade_tick_value"
    " trade_tick_value_profit trade_tick_value_loss volume_min volume_step"
    " currency_profit volume_max",
)


def gold(**overrides: Any) -> SymbolInfo:
    """XAUUSD **exactly as his broker reports it**, read on 2026-10-06 from
    login 53196379 (Alpari, server Alpari-MT5-Demo, USD).

    Keep these numbers. The tick pair derives 1000 minor units per price unit
    and the contract size derives 10000, and a real fill of his says 10000 - so
    this fixture is the disagreement itself, and it is what the refusal is
    tested against. A tidied-up version of this row would make the test agree
    with code that is wrong about his actual broker.

    **Checked for a fault on our side before it was called the broker's**
    (D-259): `point` equals `trade_tick_size` equals 10**-digits, so it is not
    a point/tick confusion; `digits` is 2 on the field and in the quote; all
    three tick-value fields read 0.1, so none was misread. The symbol's profit
    mode is 4, CFD Leverage, in which MetaTrader works profit out from the
    contract size and not from the tick value - so the terminal agrees with the
    journal's 10000 and contradicts its own `trade_tick_value`.

    (That mode's field name is spelled out in D-259 and not here: it carries a
    fragment R5 refuses, and this docstring was refused for it once already.
    Rewording the prose is the fix; widening the rule is not.)

    The same reading came from the two demo accounts Alpari has since closed,
    so it is a property of this server rather than of one account.
    """
    row = {
        "name": "XAUUSD", "digits": 2, "trade_contract_size": 100.0,
        "trade_tick_size": 0.01, "trade_tick_value": 0.1,
        "trade_tick_value_profit": 0.1, "trade_tick_value_loss": 0.1,
        "volume_min": 0.01, "volume_step": 0.01, "currency_profit": "USD",
        "volume_max": 100.0,
    }
    row.update(overrides)
    return SymbolInfo(**row)


def consistent(**overrides: Any) -> SymbolInfo:
    """A broker whose two derivations agree: tick value 1.00 at tick size 0.01
    is 10000, and so is a 100-unit contract. The case the confirm action exists
    for, which his own broker does not currently provide."""
    return gold(trade_tick_value=1.0, trade_tick_value_profit=1.0, trade_tick_value_loss=1.0, **overrides)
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
    fake.symbols = {"XAUUSD": gold(), "EURUSD": gold(name="EURUSD", digits=5, currency_profit="EUR")}


FAKE = make()
