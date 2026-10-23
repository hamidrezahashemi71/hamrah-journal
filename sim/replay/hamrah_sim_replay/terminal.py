"""A simulated MetaTrader 5 terminal: the module the real connector imports as `MetaTrader5` in SIM (D-728).

It has exactly the eleven functions on the connector's read-only allow-list (`MT5_CALLS`) and nothing else - no
order function exists on it, so even a connector that tried one could not reach a broker. Each answers from the
market at one pinned instant T, in the shapes the real package answers with: `_asdict` rows for the terminal,
the account, symbols, orders, positions and deals; rows read by key for bars.

**T is pinned per request** (`pin`), by `ReplayClient`, before the connector's code runs, so every call one
answer makes sees the same instant even when the clock moves on mid-read.

Floats exist here and only here: MetaTrader's values are floats, and the connector's own conversion turns them
back into integers - so a value this module gets wrong is refused by the real code, never passed on.
"""

from __future__ import annotations

import types
from collections import namedtuple
from decimal import Decimal
from typing import Any

from .market import Market, SymbolSpec

TerminalInfo = namedtuple("TerminalInfo", "name build connected data_path")
AccountInfo = namedtuple("AccountInfo", "login trade_mode company server currency balance equity")
SymbolInfo = namedtuple(
    "SymbolInfo",
    "name digits trade_contract_size trade_tick_size trade_tick_value trade_tick_value_profit trade_tick_value_loss"
    " volume_min volume_step volume_max currency_profit bid ask time",
)

# What the terminal's own functions are, by the allow-list's names - the guard test holds this to MT5_CALLS.
FUNCTIONS = (
    "initialize", "shutdown", "terminal_info", "account_info", "last_error",
    "orders_get", "positions_get", "symbol_info", "history_deals_get", "history_orders_get",
    "copy_rates_range",
)


def _float(scaled: int, digits: int) -> float:
    return float(Decimal(scaled).scaleb(-digits))


def symbol_row(spec: SymbolSpec, bid: int | None, ask: int | None, time: int) -> SymbolInfo:
    """The `symbol_info` row whose conversion by the real connector gives back `spec` and the quote exactly."""
    tick_size = Decimal(1).scaleb(-spec.digits)
    tick_value = Decimal(spec.value_per_unit_minor) * tick_size / 100
    loss = tick_value if spec.tick_value_symmetric else tick_value * 2
    return SymbolInfo(
        name=spec.name, digits=spec.digits,
        trade_contract_size=float(Decimal(spec.contract_value_per_unit_minor) / 100),
        trade_tick_size=float(tick_size), trade_tick_value=float(tick_value),
        trade_tick_value_profit=float(tick_value), trade_tick_value_loss=float(loss),
        volume_min=_float(spec.min_lot, 2), volume_step=_float(spec.lot_step, 2), volume_max=_float(spec.max_lot, 2),
        currency_profit=spec.currency_profit,
        bid=0.0 if bid is None else _float(bid, spec.digits),
        ask=0.0 if ask is None else _float(ask, spec.digits),
        time=time,
    )


class _Pin:
    def __init__(self) -> None:
        self.t: int | None = None

    def now(self) -> int:
        if self.t is None:
            raise RuntimeError("the simulated terminal was read with no instant pinned")
        return self.t


def make_terminal(market: Market) -> types.ModuleType:
    """The module to install as `sys.modules["MetaTrader5"]` before the connector is imported."""
    terminal: Any = types.ModuleType("hamrah_sim_terminal")
    pin = _Pin()

    def account_info() -> AccountInfo:
        account = market.account(pin.now())
        return AccountInfo(
            login=account.number, trade_mode=account.trade_mode, company=account.company, server=account.server,
            currency=account.currency, balance=_float(account.balance_minor, 2), equity=_float(account.equity_minor, 2),
        )

    def terminal_info() -> TerminalInfo:
        state = market.terminal(pin.now())
        return TerminalInfo(name=state.name, build=state.build, connected=state.connected, data_path="")

    def symbol_info(name: str) -> SymbolInfo | None:
        spec = market.spec(name)
        if spec is None:
            return None
        quote = market.quote(name, pin.now())
        if quote is None:
            return None
        return symbol_row(spec, quote.bid_scaled, quote.ask_scaled, quote.quote_time)

    def copy_rates_range(symbol: str, timeframe: int, unix_from: int, unix_to: int) -> list[dict[str, Any]] | None:
        spec = market.spec(symbol)
        if spec is None or timeframe != 1:
            return None
        return [
            {"time": bar.time, "high": _float(bar.high_scaled, spec.digits), "low": _float(bar.low_scaled, spec.digits)}
            for bar in market.bars(symbol, int(unix_from), int(unix_to), pin.now())
        ]

    terminal.initialize = lambda *args, **kwargs: True
    terminal.shutdown = lambda: None
    terminal.last_error = lambda: (1, "Success")
    terminal.terminal_info = terminal_info
    terminal.account_info = account_info
    terminal.orders_get = lambda *args, **kwargs: ()
    terminal.positions_get = lambda *args, **kwargs: ()
    terminal.symbol_info = symbol_info
    terminal.history_deals_get = lambda *args, **kwargs: ()
    terminal.history_orders_get = lambda *args, **kwargs: ()
    terminal.copy_rates_range = copy_rates_range
    terminal.pin = pin
    return terminal
