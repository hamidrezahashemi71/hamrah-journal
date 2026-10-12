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

Balance deals - his ten deposits - are left out of the list of trades and
sent beside it, as ticket, stamp and amount (day 23B-2). A deposit is not a
candidate for a trade, and it carries price 0.0 and volume 0.0, which
`price_scaled` and `volume_hundredths` rightly refuse: converting before
filtering would make one deposit refuse the whole day's history.
"""

from __future__ import annotations

from typing import Any, Mapping, Sequence

from .normalize import (
    NormalizeError,
    optional_price_scaled,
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


def split_deals(rows: Sequence[Mapping[str, Any]]) -> tuple[list[Mapping[str, Any]], list[dict[str, Any]]]:
    """The trading deals, and the balance rows left out of them - each as its
    ticket, its broker stamp and its signed amount.

    **Stamps first, amounts since** (day 23A Addendum B; day 23B-2). The read
    window is the day plus a day either side (D-282), so which of these fall on
    the day he is looking at is the journal's to decide, on the broker's clock.
    The amount is the row's `profit` - a deposit positive, a withdrawal negative
    - converted by `signed_minor`, the one exact path every money figure here
    takes. Three fields and nothing else: the comment is the broker's free text
    and nothing reads it. Converted only after the type has said what the row
    is, so a deposit's price and volume of 0.0 are never touched."""
    kept: list[Mapping[str, Any]] = []
    balance: list[dict[str, Any]] = []
    for row in rows:
        word = DEAL_TYPES.get(row["type"])
        if word is None:
            raise NormalizeError(f"deal {row['ticket']}: unknown deal type {row['type']}")
        if word == BALANCE:
            ticket = int(row["ticket"])
            balance.append({
                "ticket": f"DEAL:{ticket}",
                "broker_time_unix": int(row["time"]),
                "amount_minor": signed_minor(row["profit"], f"balance deal {ticket} amount"),
            })
        else:
            kept.append(row)
    return kept, balance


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

    `reason` goes out as MetaTrader's own number (EXIT-PRICE part 1, D-459). It
    is what says a closing deal WAS the stop (4) or the target (5), which nothing
    else read here can: the journal decides what each number means, and this
    side names none of them. No new call - `history_deals_get` already returned
    it, and the guard allows calls, not fields (D-237).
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
        "reason": int(raw["reason"]),
    }


def convert_deals(
    kept: Sequence[Mapping[str, Any]], digits: Mapping[str, int]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """The trading deals as the journal's integers, and the ones that would not
    convert - each refused by its own ticket (2026-10-13).

    **One deal that will not convert no longer fails the read.** On FeneFX-96938
    a single volume refused every row of the day, and the journal fell 1,656.55
    USD behind the broker with nothing on screen to say which deal it was. So a
    deal is refused the way an order already is (`day_orders`): by ticket, with
    the converter's own sentence, and the deals beside it untouched.

    **The position rides along, as a bare number**, because the journal must
    hold back everything else that position did: a position read without one of
    its deals has the wrong closed volume, the wrong average exit and the wrong
    place in a pyramid, and nothing downstream could tell. **So does its stamp**,
    unconverted like every other: "before the account's first trade" is judged
    from every trade's time, and a refused one is still a trade.

    A balance row that will not convert is NOT refused here - `split_deals`
    still raises, and the read still fails naming its ticket. A deposit left
    out is a wrong balance, not a missing row.
    """
    deals: list[dict[str, Any]] = []
    refused: list[dict[str, Any]] = []
    for row in kept:
        try:
            deals.append(normalize_deal(row, digits[str(row["symbol"])]))
        except NormalizeError as error:
            refused.append({
                "ticket": f"DEAL:{int(row['ticket'])}",
                "symbol": str(row["symbol"]),
                "position_id": int(row["position_id"]),
                "broker_time_unix": int(row["time"]),
                "detail": str(error),
            })
    return deals, refused


def normalize_opening_order(
    raw: Mapping[str, Any], deal_symbol: str, digits: int
) -> dict[str, Any]:
    """The stop and the target the order that opened a deal was carrying.

    **A deal carries neither.** `history_deals_get` has no `sl` and no `tp` at
    all; what was set sits on the order, and the deal names that order in its own
    `order` field. Without this a recorded `#trade` has no risk and no R:R, which
    are the two figures the card exists to produce (owner's ruling, 2026-10-07).

    **Three fields out, and nothing else.** No symbol and no scale: the deal
    already carries both, and two scales for one symbol is two chances to format a
    price against the wrong one. No ticket either - the `#trade`'s ticket stays
    `DEAL:<n>`, so nothing here enters the `ORDER:` namespace and D-233 needs no
    extension. No `state`, because nothing reads one today; the day-sync spec will
    add it when something does, and the field it adds will not be a guess about
    what it is for.

    **A pairing whose symbol disagrees raises**, rather than filling a gold card
    with an index's stop. This is the one place both rows are in hand at once, so
    it is the only place the pairing can be checked at all - D-264's rule that a
    reading must be about the thing that was asked about.

    `optional_price_scaled` is reused rather than reimplemented: MetaTrader reports
    `0.0` for a stop that was never set, and *absent* is what that means. A stop at
    zero and no stop are not the same card.
    """
    order = int(raw["ticket"])
    symbol = str(raw["symbol"])
    if symbol != deal_symbol:
        raise NormalizeError(
            f"order {order}: the terminal reports it on {symbol!r}, "
            f"but it opened a {deal_symbol!r} deal"
        )
    return {
        "order": order,
        "stop_scaled": optional_price_scaled(raw["sl"], digits),
        "target_scaled": optional_price_scaled(raw["tp"], digits),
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
