"""Executed deals, and the samples the journal measures the broker clock from.

Pure conversion, like `normalize.py`, and split out from it so neither file goes
past the length this project allows: that one is the shapes a terminal's live
state takes, this one is the shapes its history takes.

**Two things this module deliberately does NOT do.**

1. **It does not work out the broker's clock offset.** It reports what was read -
   a quote time beside the host clock reading taken next to it - and the journal
   decides whether that is a measurement (`shared/broker-clock.ts`). That is
   D-259's precedent: when the connector sends a figure it computed itself, the
   journal has nothing left to disagree with. The offset is the one number here
   that could silently put a trade on the wrong day, so it is the last one this
   file should have an opinion about.

2. **It does not turn BUY/SELL into LONG/SHORT.** On an opening deal a BUY is a
   long position; on a closing deal a BUY is what closes a SHORT. That inversion
   is a decision about what a card means, not a conversion of a number, and it
   belongs with the other fill decisions in `shared/trade-fill.ts` where it has a
   test of its own.

Balance deals - his ten deposits - are left out of the list and counted. A
deposit is not a candidate for a trade, and it carries price 0.0 and volume 0.0,
which `price_scaled` and `volume_hundredths` rightly refuse: converting before
filtering would make one deposit refuse the whole day's history. The count is
there so nothing has vanished unannounced.
"""

from __future__ import annotations

from typing import Any, Mapping, Sequence

from .normalize import (
    NormalizeError,
    price_scale,
    price_scaled,
    signed_minor,
    volume_hundredths,
)

# ENUM_DEAL_TYPE. Only the three his account produces are named; anything else is
# refused by number rather than guessed into a direction, exactly as a non-pending
# order type is (`normalize_order`).
BALANCE = "BALANCE"
DEAL_TYPES = {0: "BUY", 1: "SELL", 2: BALANCE}

# ENUM_DEAL_ENTRY. All four are named because all four are real; which of them a
# `#trade` may be filled from is the journal's decision, and it refuses the rest
# by the word below rather than by a number.
DEAL_ENTRIES = {0: "IN", 1: "OUT", 2: "INOUT", 3: "OUT_BY"}


def split_deals(rows: Sequence[Mapping[str, Any]]) -> tuple[list[Mapping[str, Any]], int]:
    """The trading deals, and how many balance rows were left out of them."""
    kept: list[Mapping[str, Any]] = []
    omitted = 0
    for row in rows:
        word = DEAL_TYPES.get(row["type"])
        if word is None:
            raise NormalizeError(f"deal {row['ticket']}: unknown deal type {row['type']}")
        if word == BALANCE:
            omitted += 1
        else:
            kept.append(row)
    return kept, omitted


def normalize_deal(raw: Mapping[str, Any], digits: int) -> dict[str, Any]:
    """One executed deal as the journal's integers.

    The ticket carries its namespace, written here from the function the row came
    from and never inferred later (D-233). `order` and `position_id` ride along as
    bare numbers: they identify other objects, and a ticket is never built out of
    one of them - which is what lets a `#plan` holding `ORDER:<n>` find its deal
    by asking the deal, instead of by assuming MetaTrader's numbering.

    The broker's own stamp goes out **unconverted**. It is a whole number of
    seconds on the broker's clock, and the journal keeps it verbatim beside the
    instant it derives from it, so a later fault in that derivation is recoverable
    rather than baked in (`PHASE2_MT5_FILL_SPEC.md` section 5).
    """
    ticket = int(raw["ticket"])
    type_word = DEAL_TYPES.get(raw["type"])
    if type_word is None or type_word == BALANCE:
        raise NormalizeError(f"deal {ticket}: {raw['type']} is not an executed trade")
    entry_word = DEAL_ENTRIES.get(raw["entry"])
    if entry_word is None:
        raise NormalizeError(f"deal {ticket}: unknown entry {raw['entry']}")

    return {
        "ticket": f"DEAL:{ticket}",
        "order": int(raw["order"]),
        "position_id": int(raw["position_id"]),
        "symbol": str(raw["symbol"]),
        "deal_type": type_word,
        "entry": entry_word,
        "price_scale": price_scale(digits),
        "price_scaled": price_scaled(raw["price"], digits),
        "volume_lots_hundredths": volume_hundredths(raw["volume"]),
        "commission_minor": signed_minor(raw["commission"], f"deal {ticket} commission"),
        "swap_minor": signed_minor(raw["swap"], f"deal {ticket} swap"),
        "profit_minor": signed_minor(raw["profit"], f"deal {ticket} profit"),
        "fee_minor": signed_minor(raw["fee"], f"deal {ticket} fee"),
        "broker_time_unix": int(raw["time"]),
    }


def normalize_clock(
    samples: Sequence[Mapping[str, Any]], recheck: Mapping[str, Any] | None
) -> dict[str, Any]:
    """The clock samples, typed and nothing more.

    One sample per symbol in the read, each a quote time beside the host clock as
    it stood at that call, plus one later re-read of the first symbol. Two things
    make the pair worth sending: several symbols agreeing is a free cross-check,
    and a quote that has not moved between the two readings is a market that is
    closed - which is the only way, with a quote time measured in whole seconds,
    to tell a true offset from a stale one.
    """
    return {
        "samples": [
            {
                "symbol": str(sample["symbol"]),
                "quote_time": int(sample["quote_time"]),
                "host_unix_ms": int(sample["host_unix_ms"]),
            }
            for sample in samples
        ],
        "recheck": None
        if recheck is None
        else {
            "symbol": str(recheck["symbol"]),
            "quote_time": int(recheck["quote_time"]),
            "host_unix_ms": int(recheck["host_unix_ms"]),
        },
    }
