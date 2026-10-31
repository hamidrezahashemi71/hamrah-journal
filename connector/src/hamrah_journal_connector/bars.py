"""Pure conversion of MetaTrader's M1 bars into the journal's integers (EXIT-PRICE part 2, D-474).

A bar is one row of the record array `copy_rates_range` answers with. **Three of
its fields are read - `time`, `high`, `low` - and they are read by key**, because
the row is a numpy record and not a named tuple. The other fields are left alone
on purpose:

- the bar's opening and closing prices are read ONLY when the journal asks with
  `ohlc=1` - the SP2L detector and the 09:30 context need them (SIG-A; the
  owner's ruling of 2026-10-31, D-852, amending D-474). Without it the answer is
  exactly the three fields it always was, so every older reader is unchanged.
  They are read by key and named `first` and `close` here: the read-only guard's
  R8 still refuses the NAME of the file builtin anywhere outside `stop_files.py`;
- the spread is never read. The owner ruled the bars are used as MetaTrader
  built them, from the bid, with no spread arithmetic (2026-10-12);
- the volumes describe the market, not his trade.

The time goes out verbatim: it is the broker's wall clock written as if it were
UTC, the same clock a deal's stamp is on, and this connector never converts a
stamp or names a zone (D-275, D-282).

This module must stay importable without the MetaTrader5 package.
"""

from __future__ import annotations

from typing import Any, Iterable

from .normalize import NormalizeError, price_scale, price_scaled

# ENUM_TIMEFRAMES: one minute. Written as the integer MetaTrader defines, because
# the package's own constant is an attribute of the module that is not on the
# read-only allow-list - and M1 is the only timeframe this connector reads.
M1 = 1
TIMEFRAME_NAME = "M1"


def normalize_bar(raw: Any, digits: int, ohlc: bool = False) -> dict[str, int]:
    """One bar. A high below its low is refused rather than passed on - and with
    `ohlc`, an opening or closing price outside the bar's own range too."""
    # float() first: a numpy scalar's repr is not the number's own.
    high = price_scaled(float(raw["high"]), digits)
    low = price_scaled(float(raw["low"]), digits)
    time = int(raw["time"])
    if high < low:
        raise NormalizeError(f"bar {time}: high {high} is below low {low}")
    if not ohlc:
        return {"time": time, "high_scaled": high, "low_scaled": low}
    first = price_scaled(float(raw["open"]), digits)
    close = price_scaled(float(raw["close"]), digits)
    for name, price in (("open", first), ("close", close)):
        if not low <= price <= high:
            raise NormalizeError(f"bar {time}: {name} {price} is outside {low}..{high}")
    return {"time": time, "open_scaled": first, "high_scaled": high, "low_scaled": low, "close_scaled": close}


def normalize_bars(symbol: str, rows: Iterable[Any], digits: int, ohlc: bool = False) -> dict[str, Any]:
    bars = sorted((normalize_bar(row, digits, ohlc) for row in rows), key=lambda bar: bar["time"])
    return {
        "symbol": symbol,
        "timeframe": TIMEFRAME_NAME,
        "price_scale": price_scale(digits),
        "bars": bars,
    }
