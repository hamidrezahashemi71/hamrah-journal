"""A controllable stand-in for the MetaTrader5 package (ported from HAMRAH's
conftest). It has the read calls the connector may make and nothing else: no
order function exists on it, so a connector that tried one would fail here
before the guard even ran."""

from __future__ import annotations

import types
from collections import namedtuple
from typing import Any

TerminalInfo = namedtuple("TerminalInfo", "name build connected")
# `equity` is read by GET /live alone (5L-A); it defaults so every older fixture keeps its six values.
AccountInfo = namedtuple("AccountInfo", "login trade_mode company server currency balance equity", defaults=(0.0,))
# `bid` and `ask` are read by GET /quote alone (PLAN-1); they default so every older fixture keeps its twelve values.
SymbolInfo = namedtuple(
    "SymbolInfo",
    "name digits trade_contract_size trade_tick_size trade_tick_value"
    " trade_tick_value_profit trade_tick_value_loss volume_min volume_step"
    " currency_profit volume_max time bid ask",
    defaults=(0.0, 0.0),
)

# The broker's clock, as every fixture below reports it: the last quote's time, on
# the server's own clock, encoded the way MetaTrader encodes it - seconds since the
# epoch as if that wall clock were UTC.
#
# These two numbers are his terminal, read on 2026-10-06: `symbol_info('XAUUSD').time`
# said 1791311253 while the host clock said 1791300453, and the difference is exactly
# 10800 seconds. Keep them, for the reason `gold()` keeps its contradiction: a tidy
# pair of numbers would let a test agree with code that is wrong about his broker.
QUOTE_TIME = 1791311253
HOST_UNIX_MS = 1791300453000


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
        "volume_max": 100.0, "time": QUOTE_TIME,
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
# `swap` and `time` are read by GET /live alone (5L-A), and default for the same reason.
TradePosition = namedtuple("TradePosition", "ticket symbol type volume price_open sl tp profit swap time", defaults=(0.0, 0))
TradeDeal = namedtuple(
    "TradeDeal",
    "ticket order time time_msc type entry magic position_id reason volume price"
    " commission swap profit fee symbol comment external_id",
)


def deal(ticket, order, time, type, entry, position_id, volume, price, commission, profit, **overrides):
    """A deal row, with the fields nothing reads defaulted (ported shape: MetaTrader's
    own `history_deals_get` namedtuple, field for field)."""
    row = {
        "ticket": ticket, "order": order, "time": time, "time_msc": time * 1000,
        "type": type, "entry": entry, "magic": 0, "position_id": position_id,
        "reason": 0, "volume": volume, "price": price, "commission": commission,
        "swap": 0.0, "profit": profit, "fee": 0.0, "symbol": "XAUUSD",
        "comment": "", "external_id": "",
    }
    row.update(overrides)
    return TradeDeal(**row)


# ---------------------------------------------------------------------------------
# His own 2026-10-06 history, as the broker reports it. Login 53196379, Alpari demo.
#
# Keep these numbers exactly. Each one was read off `history_deals_get` on the live
# terminal, and each is load-bearing somewhere:
#
#   * `385735537`'s pair is the fill D-270 settled the multiplier with, and its
#     commission is what closed that decision's open question: -0.07 in, -0.07 out,
#     read from the field rather than subtracted from a balance.
#   * `385816903` is 0.15 lot at -1.13 in and -1.12 out, which is what disproves
#     "7 USD per lot per side" - that rule predicts 1.05. Nothing in this repo may
#     model commission; it is read.
#   * `385787639` is **US30**, which the journal has no instruments row for. It has
#     to survive the whole connector intact so the journal can refuse it BY NAME.
#   * the deposit is `type 2` with price 0.0 and volume 0.0 - the row that refuses
#     the whole read if anything converts before it filters.
# ---------------------------------------------------------------------------------
GOLD_IN = deal(341997839, 385735537, 1791286533, 0, 0, 385735537, 0.01, 4146.74, -0.07, 0.0)
GOLD_OUT = deal(342001982, 385739954, 1791286945, 1, 1, 385735537, 0.01, 4152.0, -0.07, 5.26, reason=5)
BIG_IN = deal(342074340, 385816903, 1791297973, 0, 0, 385816903, 0.15, 4173.53, -1.13, 0.0)
BIG_OUT = deal(342133428, 385878713, 1791304219, 1, 1, 385816903, 0.15, 4160.98, -1.12, -188.25, reason=4)
US30_IN = deal(342046468, 385787639, 1791294662, 0, 0, 385787639, 0.01, 51550.9, -0.01, 0.0, symbol="US30")
DEPOSIT = deal(341932069, 0, 1791277691, 2, 0, 0, 0.0, 0.0, 0.0, 1000.0, symbol="", comment="Deposit")
HIS_DAY = (DEPOSIT, GOLD_IN, GOLD_OUT, US30_IN, BIG_IN, BIG_OUT)


HistoryOrder = namedtuple(
    "HistoryOrder",
    "ticket time_setup time_setup_msc time_done time_done_msc time_expiration type"
    " type_time type_filling state magic position_id position_by_id reason"
    " volume_initial volume_current price_open sl tp price_current price_stoplimit"
    " symbol comment external_id",
)


def history_order(ticket, time_done, sl, tp, symbol="XAUUSD", **overrides):
    """A finished order, field for field as MetaTrader's `history_orders_get`
    namedtuple - the same discipline `deal()` above follows, so a field the
    connector starts reading is a field that was really there."""
    row = {
        "ticket": ticket, "time_setup": time_done - 1, "time_setup_msc": (time_done - 1) * 1000,
        "time_done": time_done, "time_done_msc": time_done * 1000, "time_expiration": 0,
        "type": 0, "type_time": 0, "type_filling": 1, "state": 4, "magic": 0,
        "position_id": ticket, "position_by_id": 0, "reason": 0,
        "volume_initial": 0.01, "volume_current": 0.0, "price_open": 0.0,
        "sl": sl, "tp": tp, "price_current": 0.0, "price_stoplimit": 0.0,
        "symbol": symbol, "comment": "", "external_id": "",
    }
    row.update(overrides)
    return HistoryOrder(**row)


# ---------------------------------------------------------------------------------
# The order that opened `GOLD_IN`, `385735537`, exactly as spike 21D read it off
# his terminal: sl 0.00, tp 0.00 (D-319, corrected on the owner's ruling,
# 2026-10-08). He enters at market and sets the stop on the chart afterwards, so
# the opening order carries none. The 4141.49 / 4151.99 this row used to hold is
# the EXIT deal's stop - what a History tab's position row shows at close.
#
# `SYNTHETIC_STOP_ORDER` keeps the conversion path proven: the same order with that
# borrowed stop, under a name that does not claim to be his.
#
# **The other three openings are deliberately absent.** No order was read for them,
# and their absence exercises the path where an order cannot be found.
# ---------------------------------------------------------------------------------
GOLD_IN_ORDER = history_order(385735537, 1791286533, 0.0, 0.0)
SYNTHETIC_STOP_ORDER = history_order(385735537, 1791286533, 4141.49, 4151.99)
HIS_ORDERS = (GOLD_IN_ORDER,)

# ---------------------------------------------------------------------------------
# His three cancelled pending orders of 2026-10-06, exactly as spike 21D's CSV read
# them off his terminal (`deals_2026-10-06.csv`, run 2026-10-08): type, state,
# setup and done stamps on the broker's clock, volume and price. The last is the
# Buy Stop 0.20 @ 4195.97 placed 15:17 and cancelled 16:33 that HAMRAH_DAY_SYNC_SPEC
# §6 is about. None carried a stop or a target.
# ---------------------------------------------------------------------------------
SELL_LIMIT_015 = history_order(
    385835207, 1791299798, 0.0, 0.0, type=3, state=2, time_setup=1791299781, position_id=0,
    volume_initial=0.15, volume_current=0.15, price_open=4194.18,
)
SELL_LIMIT_020 = history_order(
    385835371, 1791299847, 0.0, 0.0, type=3, state=2, time_setup=1791299806, position_id=0,
    volume_initial=0.20, volume_current=0.20, price_open=4193.98,
)
BUY_STOP_020 = history_order(
    385836186, 1791304436, 0.0, 0.0, type=4, state=2, time_setup=1791299873, position_id=0,
    volume_initial=0.20, volume_current=0.20, price_open=4195.97,
)
CANCELLED_ORDERS = (SELL_LIMIT_015, SELL_LIMIT_020, BUY_STOP_020)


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
    def symbol_info(symbol: str) -> Any:
        """The stored row, with its quote time moved on by `quote_step` seconds per
        call. `quote_step = 0` is a market that is closed: the last quote stands
        still, which is the only thing that distinguishes a stale reading from a
        true offset when the quote is measured in whole seconds (day 21)."""
        row = fake.symbols.get(symbol)
        if row is None:
            return record("symbol_info", None)
        moved = row._replace(time=row.time + fake.quote_bumps * fake.quote_step)
        fake.quote_bumps += 1
        return record("symbol_info", moved)

    def history_deals_get(unix_from: Any = None, unix_to: Any = None, **kwargs: Any) -> Any:
        """Filtered on the deal's own stamp, inclusive at both ends. The journal only
        ever passes integers, and that is the point of the measurement behind it: given
        a naive `datetime` the real package reads the window in the HOST's zone."""
        fake.calls.append("history_deals_get")
        if fake.deals_result is None:
            return None
        return tuple(row for row in fake.deals_result if unix_from <= row.time <= unix_to)

    def history_orders_get(unix_from: Any = None, unix_to: Any = None, **kwargs: Any) -> Any:
        """The finished orders in the window, filtered on when each one was done —
        the same integer bounds the deals are read with (21C)."""
        fake.calls.append("history_orders_get")
        if fake.orders_history_result is None:
            return None
        return tuple(row for row in fake.orders_history_result if unix_from <= row.time_done <= unix_to)

    def copy_rates_range(symbol: Any, timeframe: Any, unix_from: Any, unix_to: Any) -> Any:
        """The stored bars of that symbol whose opening minute is in the window,
        inclusive at both ends, as rows read by key. What it was asked is kept, so
        a test can hold the timeframe and the bounds to integers."""
        fake.calls.append("copy_rates_range")
        fake.rates_asked.append((symbol, timeframe, unix_from, unix_to))
        if fake.rates_result is None:
            return None
        return [row for row in fake.rates_result.get(symbol, ()) if unix_from <= row["time"] <= unix_to]

    fake.symbol_info = symbol_info
    fake.copy_rates_range = copy_rates_range
    fake.history_deals_get = history_deals_get
    fake.history_orders_get = history_orders_get
    reset(fake)
    return fake


def reset(fake: Any) -> None:
    fake.calls.clear()
    fake.initialize_result = True
    fake.terminal_result = TerminalInfo("MetaTrader 5", 6182, True)
    fake.account_result = AccountInfo(12345678, 0, "Alpari", "Alpari-MT5-Demo", "USD", 10000.0)
    fake.orders_result = ()
    fake.positions_result = ()
    fake.deals_result = ()
    fake.orders_history_result = ()
    fake.rates_result = {}
    fake.rates_asked = []
    # A live market by default: each quote read moves on a second.
    fake.quote_step = 1
    fake.quote_bumps = 0
    fake.symbols = {
        "XAUUSD": gold(),
        "EURUSD": gold(name="EURUSD", digits=5, currency_profit="EUR"),
        # US30 as D-274 measured it on his terminal. The journal has no row for it;
        # the connector must still read it, so that the refusal can name it.
        "US30": gold(name="US30", digits=1, trade_contract_size=1.0, trade_tick_size=0.1),
    }


FAKE = make()
