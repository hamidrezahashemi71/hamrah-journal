"""The bar file the replay plays: a MetaTrader 5 M1 export (SIM-1, D-729).

The one format SIM-1 reads is what MetaTrader's own export writes - his FeneFX exports and the 2021-2025 files cut
from the FX LAB database share it. The recorder writes no bars, so there is no second format to read:

    <DATE>  <TIME>  <OPEN>  <HIGH>  <LOW>  <CLOSE>  <TICKVOL>  <VOL>  <SPREAD>      tab-separated, CRLF or LF
    2026.01.02  01:05:00  4327.260  4331.190  4327.160  4330.650  163  0  16

Times are the broker's wall clock (SIM-K1) and go out as written. Prices become integers at the symbol's scale
here, once, **rounded half away from zero to the symbol's digits** - our convention for an export that carries one
decimal past them (his FeneFX gold file: `4659.005` on a 2-digit symbol, owner's first run F1, D-740). A cell that is
not a number, not positive once rounded, or with more decimals than that refuses the whole file by its line.
The spread is in points, which is the symbol's own last digit, so ask = bid + spread with no conversion. A file
without the `<SPREAD>` column is read too; its spread is the configured constant (SIM-B4).
"""

from __future__ import annotations

import calendar
from bisect import bisect_left, bisect_right
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path

HEADER = ("<DATE>", "<TIME>", "<OPEN>", "<HIGH>", "<LOW>", "<CLOSE>", "<TICKVOL>", "<VOL>")
SPREAD = "<SPREAD>"


class BarFileError(ValueError):
    """The file is not an M1 export this replay can serve exactly."""


@dataclass(frozen=True)
class Bar:
    time: int
    open: int
    high: int
    low: int
    close: int
    spread: int | None


def _scaled(text: str, digits: int, where: str) -> int:
    try:
        written = Decimal(text)
        if not written.is_finite():
            raise InvalidOperation
        rounded = written.scaleb(digits).quantize(Decimal(1), rounding=ROUND_HALF_UP)
    except InvalidOperation as exc:
        raise BarFileError(f"{where}: {text!r} is not a price") from exc
    # The export writes one decimal past the symbol's digits; more than that is a symbol whose `digits` is wrong in
    # sim.json - rounding it would serve every price at the wrong scale (data-integrity-reviewer, D-740).
    if -int(written.as_tuple().exponent) > digits + 1:
        raise BarFileError(f"{where}: {text!r} has more decimals than a {digits}-digit symbol's export - is the symbol's digits right?")
    if rounded <= 0:
        raise BarFileError(f"{where}: {text!r} is not a positive price at {digits} digits")
    return int(rounded)


def _broker_seconds(date: str, time: str, where: str) -> int:
    try:
        year, month, day = (int(part) for part in date.split("."))
        hour, minute, second = (int(part) for part in time.split(":"))
    except ValueError as exc:
        raise BarFileError(f"{where}: {date} {time} is not YYYY.MM.DD HH:MM:SS") from exc
    if second != 0:
        raise BarFileError(f"{where}: {time} is not a bar's opening minute")
    return calendar.timegm((year, month, day, hour, minute, 0))


def read_bar_text(text: str, digits: int) -> list[Bar]:
    lines = text.lstrip("\ufeff").splitlines()
    if not lines:
        raise BarFileError("the bar file is empty")
    columns = tuple(lines[0].split("\t"))
    has_spread = columns == (*HEADER, SPREAD)
    if not has_spread and columns != HEADER:
        raise BarFileError(f"the header is not MetaTrader's M1 export: {lines[0]!r}")
    bars: list[Bar] = []
    for number, line in enumerate(lines[1:], start=2):
        if line.strip() == "":
            continue
        cells = line.split("\t")
        where = f"line {number}"
        if len(cells) != len(columns):
            raise BarFileError(f"{where}: {len(cells)} cells, the header has {len(columns)}")
        open_, high, low, close = (_scaled(cell, digits, where) for cell in cells[2:6])
        if not low <= min(open_, close) <= max(open_, close) <= high:
            raise BarFileError(f"{where}: open and close are not inside low..high")
        spread = int(cells[8]) if has_spread else None
        if spread is not None and spread < 0:
            raise BarFileError(f"{where}: a negative spread")
        bars.append(Bar(_broker_seconds(cells[0], cells[1], where), open_, high, low, close, spread))
    for before, after in zip(bars, bars[1:]):
        if after.time <= before.time:
            raise BarFileError(f"the bars are not in time order at {after.time}")
    if not bars:
        raise BarFileError("the bar file holds no bars")
    return bars


def read_bar_file(path: Path, digits: int) -> list[Bar]:
    return read_bar_text(path.read_text(encoding="ascii"), digits)


class BarSeries:
    """The bars by time, for the clock's jumps and the market's cuts."""

    def __init__(self, bars: list[Bar]) -> None:
        self.bars = bars
        self.times = [bar.time for bar in bars]

    def next_bar_after(self, t: int) -> int | None:
        index = bisect_right(self.times, t)
        return self.times[index] if index < len(self.times) else None

    def first_bar_from(self, t: int) -> int | None:
        index = bisect_left(self.times, t)
        return self.times[index] if index < len(self.times) else None

    def between(self, unix_from: int, unix_to: int) -> list[Bar]:
        return self.bars[bisect_left(self.times, unix_from):bisect_right(self.times, unix_to)]

    def last_opened_by(self, t: int) -> Bar | None:
        """The last bar whose opening minute is at or before `t`."""
        index = bisect_right(self.times, t)
        return self.bars[index - 1] if index > 0 else None
