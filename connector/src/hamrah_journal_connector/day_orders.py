"""Every order of the read window, as the day sync needs it (day 23A).

Pure conversion, beside `deals.py` and for the same reason: the shapes a
terminal's history takes, one file per subject so neither grows past the length
this project allows.

**What it reads is the owner's ruling of 2026-10-08, and nothing past it**:
`state`, `type`, `time_setup`, `time_done`, `position_id`, `volume_initial`,
`price_open`, `sl`, `tp` - plus `ticket` and `symbol`, which every row is named
by. The guard allows calls, not fields (D-237), so that list is a discipline of
this file; `connector-guard.test.ts` measured each wire key and word below
before a line here was written.

**Two things it deliberately does not do.**

1. **It does not decide which day an order belongs to.** It reports the broker's
   stamps (`setup_unix`, `done_unix`); the journal converts them with the clock
   it measured, as it does for deals (D-279).
2. **It does not decide what an order becomes.** A pending order may become a
   `#plan`, a market order never does (owner's ruling R-c) - that is the
   journal's registry speaking, not this file.

`price_stoplimit` is not on the ruled list, so a stop-limit order's entry is
reported as absent rather than read from the wrong field: its `price_open` is
the price that arms it, not the one it fills at (`normalize_order`'s note).
"""

from __future__ import annotations

from typing import Any, Callable, Mapping, Sequence

from .normalize import NormalizeError, optional_price_scaled, price_scale, volume_hundredths

# MetaTrader's ENUM_ORDER_TYPE, as words. The direction is the side the order
# opens; CLOSE_BY opens nothing, so it has none.
PLACED_TYPES: dict[int, tuple[str, str | None]] = {
    0: ("BUY", "LONG"),
    1: ("SELL", "SHORT"),
    2: ("BUY_LIMIT", "LONG"),
    3: ("SELL_LIMIT", "SHORT"),
    4: ("BUY_STOP", "LONG"),
    5: ("SELL_STOP", "SHORT"),
    6: ("BUY_STOP_LIMIT", "LONG"),
    7: ("SELL_STOP_LIMIT", "SHORT"),
    8: ("CLOSE_BY", None),
}
STOP_LIMIT_TYPES = {6, 7}

# MetaTrader's ENUM_ORDER_STATE, as words.
STATES: dict[int, str] = {
    0: "STARTED",
    1: "PLACED",
    2: "CANCELED",
    3: "PARTIAL",
    4: "FILLED",
    5: "REJECTED",
    6: "EXPIRED",
    7: "REQUEST_ADD",
    8: "REQUEST_MODIFY",
    9: "REQUEST_CANCEL",
}


def normalize_day_order(raw: Mapping[str, Any], digits: int) -> dict[str, Any]:
    """One order, finished or still active. An unknown type or state is refused
    by its number - never mapped to the nearest word, the deals' own rule (D-281)."""
    ticket = int(raw["ticket"])
    if raw["type"] not in PLACED_TYPES:
        raise NormalizeError(f"order {ticket}: unknown order type {raw['type']}")
    if raw["state"] not in STATES:
        raise NormalizeError(f"order {ticket}: unknown order state {raw['state']}")
    placed_type, direction = PLACED_TYPES[raw["type"]]
    entry = None if raw["type"] in STOP_LIMIT_TYPES else optional_price_scaled(raw["price_open"], digits)
    done = int(raw["time_done"])
    position = int(raw["position_id"])
    return {
        "ticket": f"ORDER:{ticket}",
        "symbol": str(raw["symbol"]),
        "placed_type": placed_type,
        "direction": direction,
        "state": STATES[raw["state"]],
        "setup_unix": int(raw["time_setup"]),
        # 0 is MetaTrader's "not done yet" (an active order), and absent is what it means.
        "done_unix": done if done > 0 else None,
        "position_id": position if position > 0 else None,
        "volume_lots_hundredths": volume_hundredths(raw["volume_initial"]),
        "price_scale": price_scale(digits),
        # A market order reports 0.0 here: it named no price, and absent is what that means.
        "entry_scaled": entry,
        "stop_scaled": optional_price_scaled(raw["sl"], digits),
        "target_scaled": optional_price_scaled(raw["tp"], digits),
    }


def day_orders(
    rows: Sequence[Mapping[str, Any]],
    digits: Mapping[str, int],
    digits_of: Callable[[str], int | None],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Every order in the window and every active one, in ticket order.

    **The symbol set IS widened here - for scales only, never for the clock.** A
    cancelled order's symbol may have no deal that day, so its scale is asked for
    through `digits_of` (the client's `symbol_info`, read after the clock's
    recheck); it is never sampled, so a market shut for hours cannot cost him the
    instant on every row - the reason the opening-order filter stays narrow. A
    symbol the terminal cannot describe is refused by name, row by row, rather
    than failing the deals beside it.

    **And so is an order that will not convert** (`data-integrity-reviewer`, 23A-1):
    an unknown type or state, a price the digits do not hold, a volume finer than a
    hundredth. Raising here would fail the whole read - every `#trade` fill of the
    day - for one odd pending order, so it is refused by ticket with the reason
    the converter gave, and the deals beside it are untouched.
    """
    known = dict(digits)
    orders: list[dict[str, Any]] = []
    refused: list[dict[str, Any]] = []
    for row in sorted(rows, key=lambda r: int(r["ticket"])):
        symbol = str(row["symbol"])
        if symbol not in known:
            scale = digits_of(symbol)
            if scale is None:
                refused.append(_refusal(row, "symbol-unreadable", ""))
                continue
            known[symbol] = scale
        try:
            orders.append(normalize_day_order(row, known[symbol]))
        except NormalizeError as error:
            refused.append(_refusal(row, "unconvertible", str(error)))
    return orders, refused


def _refusal(row: Mapping[str, Any], reason: str, detail: str) -> dict[str, Any]:
    return {"ticket": f"ORDER:{int(row['ticket'])}", "symbol": str(row["symbol"]), "reason": reason, "detail": detail}
