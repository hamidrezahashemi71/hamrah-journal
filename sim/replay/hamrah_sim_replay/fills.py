"""The fill engine: one closed M1 bar applied to the book (HAMRAH_SIM_SPEC.md §6, SIM-F1..F6, D-745).

Pure apart from the book it is handed: a bar in, what happened out. Integers only. For each closed bar, in order:

1. **Expiry (SIM-F5)** - a pending order whose `expires_broker` is at or before the bar's opening minute is out,
   EXPIRED, at its expiry; it never sees the bar.
2. **Fills (SIM-F2, F3)** - bid is the bar's price, ask = bid + the bar's spread (the file's, else the constant).
   BUY_LIMIT fills when the ask's low reaches its price, BUY_STOP when the ask's high does; SELL_LIMIT on the bid's
   high, SELL_STOP on the bid's low. At its price, moved by the slippage against the trader (SIM-F6) - never at the
   bar's open, never as a market order.
3. **Exits (SIM-F4)** - a BUY position closes on the bid, a SELL on the ask: the stop by first touch, the target by
   first touch, and when both fall in one bar the **stop first**. A position opened in this same bar is judged on
   its stop alone: the bar says the price passed through both the entry and the stop, not in which order, so the
   worse is taken, and its target waits for the next bar (D-745 - the conservative reading of F4).

Gaps are not modelled: a level jumped over by a bar's open still fills at the level (SIM-F3's "at its price").
"""

from __future__ import annotations

from dataclasses import dataclass

from .bar_file import Bar
from .market import MINUTE
from .book import EXPIRED, REASON_SL, REASON_TP, Book, Pending, Position


@dataclass(frozen=True)
class Happened:
    """One change the executor answers or the recorder writes: an order filled or expired, a position closed."""

    kind: str  # FILLED | EXPIRED | CLOSED
    request_id: str | None
    order: int
    position: int
    at: int


def _touches(pending: Pending, bar: Bar, spread: int) -> bool:
    ask_low, ask_high = bar.low + spread, bar.high + spread
    if pending.type_name == "BUY_LIMIT":
        return ask_low <= pending.price
    if pending.type_name == "BUY_STOP":
        return ask_high >= pending.price
    if pending.type_name == "SELL_LIMIT":
        return bar.high >= pending.price
    return bar.low <= pending.price  # SELL_STOP


def _exit(position: Position, bar: Bar, spread: int, stop_only: bool) -> tuple[int, int] | None:
    """(level, reason) when the bar takes the position out; the stop first."""
    low, high = (bar.low, bar.high) if position.buy else (bar.low + spread, bar.high + spread)
    stopped = position.sl > 0 and (low <= position.sl if position.buy else high >= position.sl)
    if stopped:
        return position.sl, REASON_SL
    if stop_only:
        return None
    reached = position.tp > 0 and (high >= position.tp if position.buy else low <= position.tp)
    return (position.tp, REASON_TP) if reached else None


def against(buy_side: bool, level: int, slippage: int) -> int:
    """A price moved by the slippage against the trader: up when he buys, down when he sells (SIM-F6)."""
    return level + slippage if buy_side else level - slippage


def apply_bar(book: Book, bar: Bar, spread: int, slippage: int) -> list[Happened]:
    happened: list[Happened] = []
    for pending in sorted(book.pendings.values(), key=lambda p: p.ticket):
        if pending.expiry <= bar.time:
            book.finish(pending, EXPIRED, pending.expiry)
            happened.append(Happened("EXPIRED", pending.request_id, pending.ticket, 0, pending.expiry))
    opened_here: set[int] = set()
    for pending in sorted(book.pendings.values(), key=lambda p: p.ticket):
        if pending.setup <= bar.time and _touches(pending, bar, spread):
            position = book.fill(pending, against(pending.buy, pending.price, slippage), bar.time)
            opened_here.add(position.ticket)
            happened.append(Happened("FILLED", pending.request_id, pending.ticket, position.ticket, bar.time))
    for position in sorted(book.positions.values(), key=lambda p: p.ticket):
        if position.opened >= bar.time + MINUTE:
            continue  # opened after this bar closed
        # Opened in this bar - filled here, or by hand at any second of it: its stop alone (data-integrity-reviewer, SIM-2b).
        within = bar.time <= position.opened < bar.time + MINUTE
        out = _exit(position, bar, spread, stop_only=position.ticket in opened_here or within)
        if out is not None:
            level, reason = out
            book.close(position, against(not position.buy, level, slippage), bar.time, reason)
            happened.append(Happened("CLOSED", position.request_id, position.ticket, position.ticket, bar.time))
    return happened


def expire_until(book: Book, t: int) -> list[Happened]:
    """Pending orders whose expiry passed by `t` with no closed bar since - EXPIRED at their expiry."""
    happened: list[Happened] = []
    for pending in sorted(book.pendings.values(), key=lambda p: p.ticket):
        if pending.expiry <= t:
            book.finish(pending, EXPIRED, pending.expiry)
            happened.append(Happened("EXPIRED", pending.request_id, pending.ticket, 0, pending.expiry))
    return happened
