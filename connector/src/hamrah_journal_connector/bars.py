"""Pure conversion of MetaTrader's M1 bars into the journal's integers (EXIT-PRICE part 2, D-474).

A bar is one row of the record array `copy_rates_range` answers with. **Three of
its fields are read - `time`, `high`, `low` - and they are read by key**, because
the row is a numpy record and not a named tuple. The other fields are left alone
on purpose:

- the bar's opening price is never read. The read-only guard's R8 refuses that
  name anywhere outside `stop_files.py`, and nothing here needs it;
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


def normalize_bar(raw: Any, digits: int) -> dict[str, int]:
    """One bar. A high below its low is refused rather than passed on."""
    # float() first: a numpy scalar's repr is not the number's own.
    high = price_scaled(float(raw["high"]), digits)
    low = price_scaled(float(raw["low"]), digits)
    time = int(raw["time"])
    if high < low:
        raise NormalizeError(f"bar {time}: high {high} is below low {low}")
    return {"time": time, "high_scaled": high, "low_scaled": low}


def normalize_bars(symbol: str, rows: Iterable[Any], digits: int) -> dict[str, Any]:
    bars = sorted((normalize_bar(row, digits) for row in rows), key=lambda bar: bar["time"])
    return {
        "symbol": symbol,
        "timeframe": TIMEFRAME_NAME,
        "price_scale": price_scale(digits),
        "bars": bars,
    }
