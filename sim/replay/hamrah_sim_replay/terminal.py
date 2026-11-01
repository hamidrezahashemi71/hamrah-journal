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

from .book import PLACED
from .ea_rules import ORDER_TYPE_NUMBERS
from .market import Market, SymbolSpec, WireBar

TerminalInfo = namedtuple("TerminalInfo", "name build connected data_path")
AccountInfo = namedtuple("AccountInfo", "login trade_mode company server currency balance equity")
SymbolInfo = namedtuple(
    "SymbolInfo",
    "name digits trade_contract_size trade_tick_size trade_tick_value trade_tick_value_profit trade_tick_value_loss"
    " volume_min volume_step volume_max currency_profit bid ask time",
)

# The trading rows (SIM-2): the fields the connector reads of each, as the MetaTrader5 package names them.
TradeOrder = namedtuple(
    "TradeOrder",
    "ticket time_setup time_done type state position_id volume_initial volume_current price_open price_stoplimit sl tp symbol",
)
TradePosition = namedtuple("TradePosition", "ticket time type volume price_open sl tp profit swap symbol")
TradeDeal = namedtuple(
    "TradeDeal", "ticket order time time_msc type entry position_id volume price commission swap profit fee symbol reason",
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
        return [_rate(bar, spec.digits) for bar in market.bars(symbol, int(unix_from), int(unix_to), pin.now())]

    def _rate(bar: WireBar, digits: int) -> dict[str, Any]:
        # The row MetaTrader's record array holds: time, high, low - and, where the bar has them, its open and close
        # (SIG-A engine, D-860); the connector reads those only when the journal asks with `ohlc=1`.
        rate: dict[str, Any] = {"time": bar.time, "high": _float(bar.high_scaled, digits), "low": _float(bar.low_scaled, digits)}
        if bar.open_scaled is not None and bar.close_scaled is not None:
            rate["open"], rate["close"] = _float(bar.open_scaled, digits), _float(bar.close_scaled, digits)
        return rate

    def _digits() -> int:
        spec = market.spec(market.played_symbol)
        return 0 if spec is None else spec.digits

    def orders_get(*args: Any, **kwargs: Any) -> tuple[TradeOrder, ...]:
        t, digits = pin.now(), _digits()
        return tuple(
            TradeOrder(p.ticket, p.setup, 0, ORDER_TYPE_NUMBERS[p.type_name], PLACED, 0, _float(p.lots, 2), _float(p.lots, 2),
                       _float(p.price, digits), 0.0, _float(p.sl, digits), _float(p.tp, digits), market.played_symbol)
            for p in market.rows()["pendings"] if p.setup <= t
        )

    def positions_get(*args: Any, **kwargs: Any) -> tuple[TradePosition, ...]:
        t, digits = pin.now(), _digits()
        return tuple(
            TradePosition(p.ticket, p.opened, 0 if p.buy else 1, _float(p.lots, 2), _float(p.price, digits), _float(p.sl, digits),
                          _float(p.tp, digits), _float(market.position_profit(p.ticket, t), 2), 0.0, market.played_symbol)
            for p in market.rows()["positions"] if p.opened <= t
        )

    def history_deals_get(unix_from: int, unix_to: int, *args: Any, **kwargs: Any) -> tuple[TradeDeal, ...]:
        t, digits = pin.now(), _digits()
        return tuple(
            TradeDeal(d.ticket, d.order, d.time, d.time_msc, 0 if d.buy else 1, d.entry, d.position_id, _float(d.lots, 2),
                      _float(d.price, digits), 0.0, 0.0, _float(d.profit_minor, 2), 0.0, market.played_symbol, d.reason)
            for d in market.rows()["deals"] if int(unix_from) <= d.time <= min(int(unix_to), t)
        )

    def history_orders_get(unix_from: int, unix_to: int, *args: Any, **kwargs: Any) -> tuple[TradeOrder, ...]:
        t, digits = pin.now(), _digits()
        return tuple(
            TradeOrder(o.ticket, o.setup, o.done, o.type, o.state, o.position_id, _float(o.lots, 2), 0.0, _float(o.price_open, digits),
                       0.0, _float(o.sl, digits), _float(o.tp, digits), market.played_symbol)
            for o in market.rows()["history"] if int(unix_from) <= o.done <= min(int(unix_to), t)
        )

    terminal.initialize = lambda *args, **kwargs: True
    terminal.shutdown = lambda: None
    terminal.last_error = lambda: (1, "Success")
    terminal.terminal_info = terminal_info
    terminal.account_info = account_info
    terminal.orders_get = orders_get
    terminal.positions_get = positions_get
    terminal.symbol_info = symbol_info
    terminal.history_deals_get = history_deals_get
    terminal.history_orders_get = history_orders_get
    terminal.copy_rates_range = copy_rates_range
    terminal.pin = pin
    return terminal
