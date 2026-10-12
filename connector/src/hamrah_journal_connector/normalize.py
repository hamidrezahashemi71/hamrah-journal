"""Pure conversion of MetaTrader values into the journal's integers.

Ported from HAMRAH's connector (its refusal method: a value that is not on the
target grid is refused, never rounded to it). Since 2026-10-13 "on the grid" is
`whole_units`' measure - within a millionth of the unit - because the terminal's
doubles are not always the nearest one to the decimal they stand for. The
specification's own derivation (`exact_minor`) is unchanged: it vouches for a
money multiplier and stays exact. The shapes are new: the journal holds a price as an integer at
the instrument's scale (price_scale = 10 ** digits) and a volume in hundredths
of a lot (PHASE2_MT5_FILL_SPEC.md section 6).

The ticket carries its namespace, written here from the function the row came
from and never inferred later (D-233).

This module must stay importable without the MetaTrader5 package, so its enum
values are mirrored as plain ints.
"""

from __future__ import annotations

import math
from decimal import ROUND_HALF_EVEN, Decimal
from typing import Any, Mapping


class NormalizeError(ValueError):
    """A raw value cannot be represented exactly in the journal's integers."""


def price_scale(digits: int) -> int:
    if digits < 0:
        raise NormalizeError(f"negative digits: {digits}")
    return 10**digits


# How far from a whole unit a float may sit and still be that unit: a millionth of
# the unit itself - of a hundredth of a lot, of a cent, of a tick.
UNIT_TOLERANCE = Decimal("0.000001")


def whole_units(value: float, decimals: int) -> int | None:
    """`value` as a whole number of its unit (10 ** -decimals), or None.

    **The one place a float becomes an integer** (owner's ruling, 2026-10-13).
    MetaTrader reports doubles, and a double cannot hold most decimals: on
    FeneFX-96938 half of 3.68 lots arrived as 1.8399999999999999, and requiring
    the float's own digits to land on the grid refused the whole day's read for
    it. So the measure is the distance to the nearest whole unit, **relative to
    the unit**: under a millionth of it is the float's representation and
    nothing else, and it can never move a value by a hundredth, a cent or a
    tick. Anything further off is not that unit, and the caller refuses it.

    The float is taken at its exact binary value - `Decimal(float)`, not its
    `repr` - so what is judged is the number the terminal sent.
    """
    if not math.isfinite(value):
        return None
    units = Decimal(value).scaleb(decimals)
    nearest = units.to_integral_value(rounding=ROUND_HALF_EVEN)
    return int(nearest) if abs(units - nearest) < UNIT_TOLERANCE else None


def price_scaled(value: float, digits: int) -> int:
    scaled = whole_units(value, digits)
    if scaled is None:
        raise NormalizeError(f"price {value!r} does not fit in {digits} digits")
    if scaled <= 0:
        raise NormalizeError(f"price {value!r} is not positive")
    return scaled


def optional_price_scaled(value: float, digits: int) -> int | None:
    # MetaTrader reports 0.0 for a stop or target that is not set.
    return None if value == 0 else price_scaled(value, digits)


def volume_hundredths(lots: float) -> int:
    hundredths = whole_units(lots, 2)
    if hundredths is None:
        raise NormalizeError(f"volume {lots!r} lots is not a whole hundredth of a lot")
    if hundredths <= 0:
        raise NormalizeError(f"volume {lots!r} lots is not positive")
    return hundredths


def signed_minor(value: float, what: str) -> int:
    """Minor units of a figure the broker charged or paid. **Signed, and zero is a
    real answer** - unlike `exact_minor`, which vouches for a specification and
    refuses anything that is not positive (day 21).

    Commission is negative (-0.07 -> -7), swap is 0 on every intraday deal he
    has, and an opening deal's profit is exactly 0. None of those is a fault, so
    none may be refused - but the exactness rule is the same one and for the same
    reason: a figure that had to be rounded to become an integer is not what the
    broker charged, and nothing downstream could tell.
    """
    minor = whole_units(value, 2)
    if minor is None:
        raise NormalizeError(f"{what} is not a whole number of minor units: {value!r}")
    return minor


def exact_minor(value: Decimal, what: str) -> int:
    """An exact integer number of minor units, or a refusal. **Never rounded.**

    The seeded XAUUSD row multiplies the money at risk of every card in the
    journal. A figure that had to be rounded to become an integer is not the
    broker's specification any more, and there is no way to tell that by
    looking at it afterwards.
    """
    if value <= 0:
        raise NormalizeError(f"{what} is not positive: {value}")
    if value != value.to_integral_value():
        raise NormalizeError(f"{what} is not a whole number of minor units: {value}")
    return int(value)


# ENUM_ACCOUNT_TRADE_MODE
TRADE_MODES = {0: "DEMO", 1: "CONTEST", 2: "REAL"}

# ENUM_ORDER_TYPE, pending types only: an orders_get row of any other type is
# refused by name rather than guessed into a direction.
PENDING_ORDER_TYPES = {
    2: ("BUY_LIMIT", "LONG"),
    3: ("SELL_LIMIT", "SHORT"),
    4: ("BUY_STOP", "LONG"),
    5: ("SELL_STOP", "SHORT"),
    6: ("BUY_STOP_LIMIT", "LONG"),
    7: ("SELL_STOP_LIMIT", "SHORT"),
}
STOP_LIMIT_TYPES = {6, 7}

# ENUM_POSITION_TYPE
POSITION_DIRECTIONS = {0: "LONG", 1: "SHORT"}


def normalize_terminal(raw: Mapping[str, Any]) -> dict[str, Any]:
    return {"name": str(raw["name"]), "build": int(raw["build"]), "connected": bool(raw["connected"])}


def normalize_account(raw: Any) -> dict[str, Any]:
    """Read by attribute: the read-only guard refuses the name of an MT5
    function spelled as a string, and the account's number is called `login`.

    **`balance`, not `equity`** (owner's ruling, day 23B-2): the figure the
    journal's derived balance is reconciled against. It is read and compared,
    never stored (D-003) - the journal's balance stays a consequence of its cards.
    """
    number = int(raw.login)
    if raw.trade_mode not in TRADE_MODES:
        raise NormalizeError(f"account {number}: unknown trade mode {raw.trade_mode}")
    return {
        "number": number,
        "company": str(raw.company),
        "server": str(raw.server),
        "currency": str(raw.currency),
        "trade_mode": TRADE_MODES[raw.trade_mode],
        "balance_minor": signed_minor(raw.balance, f"account {number} balance"),
    }


def normalize_order(raw: Mapping[str, Any], digits: int) -> dict[str, Any]:
    """A pending order. A stop-limit order fills at its limit price, so that is
    the entry, and the price that arms it is the trigger (unverified against a
    live terminal until one is seen there)."""
    ticket = raw["ticket"]
    if raw["type"] not in PENDING_ORDER_TYPES:
        raise NormalizeError(f"order {ticket}: type {raw['type']} is not a pending order")
    name, direction = PENDING_ORDER_TYPES[raw["type"]]
    stop_limit = raw["type"] in STOP_LIMIT_TYPES
    return {
        "ticket": f"ORDER:{int(ticket)}",
        "symbol": str(raw["symbol"]),
        "direction": direction,
        "pending_type": name,
        # What is still waiting to fill, which is what the order commits to now.
        "volume_lots_hundredths": volume_hundredths(raw["volume_current"]),
        "price_scale": price_scale(digits),
        "entry_scaled": price_scaled(raw["price_stoplimit"] if stop_limit else raw["price_open"], digits),
        "trigger_scaled": price_scaled(raw["price_open"], digits) if stop_limit else None,
        "stop_scaled": optional_price_scaled(raw["sl"], digits),
        "target_scaled": optional_price_scaled(raw["tp"], digits),
    }


# The longest server name the journal accepts (its schema's own bound). A longer
# one is refused here, by name, rather than sent to be refused there without one.
SERVER_NAME_MAX = 64


def server_name(value: Any) -> str:
    """The broker's server name, or a refusal. **Never an empty string.**

    The journal keeps an instrument's definition per account, and the server is
    half of which account that is. A blank one would be stored as if it named
    something, and nothing downstream could tell it from a real answer - the
    same reason a rounded figure is refused rather than sent.
    """
    if not isinstance(value, str) or value.strip() == "":
        raise NormalizeError(f"server name {value!r} is empty")
    if len(value) > SERVER_NAME_MAX:
        raise NormalizeError(f"server name {value!r} is longer than {SERVER_NAME_MAX} characters")
    return value


def normalize_specification(
    raw: Mapping[str, Any], account_currency: str, account_login: int, account_server: Any
) -> dict[str, Any]:
    """A symbol's contract specification, as the journal's integers (day 19).

    **Two derivations of the same number are sent, on purpose.**
    `value_per_unit_minor` comes from the tick value and tick size;
    `contract_value_per_unit_minor` comes from the contract size. They should be
    equal, and when they are not, *nothing here picks a winner* — the journal
    refuses and shows both (PHASE2_MT5_FILL_SPEC.md section 6.1: "a mismatch
    against the value above is a reason to stop, not to pick one").

    **Measured on his terminal, 2026-09-21, both logins:** they are not equal.
    Alpari reports tick value 0.1 at tick size 0.01 (-> 1000) while reporting a
    100-ounce contract (-> 10000), and a real fill of his says 10000. So the
    disagreement is the normal case here, not a hypothetical, and this function
    must keep returning both rather than growing an opinion.

    What it DOES refuse is a value that cannot be represented exactly, and a
    server name that is blank or longer than the journal can hold. It reports
    the currency and the profit/loss symmetry as facts; whether those disqualify
    the figure is the journal's decision (shared/instrument-spec.ts), because it
    is a comparison against the account, not a conversion.
    """
    tick_size = Decimal(repr(raw["trade_tick_size"]))
    tick_value = Decimal(repr(raw["trade_tick_value"]))
    if tick_size <= 0:
        raise NormalizeError(f"tick size {raw['trade_tick_size']!r} is not positive")

    return {
        "symbol": str(raw["symbol"]),
        "price_scale": price_scale(int(raw["digits"])),
        # Minor units per 1.00 price unit per 1.00 lot, from the tick pair.
        "value_per_unit_minor": exact_minor(tick_value / tick_size * 100, "tick value per price unit"),
        # The same figure from the contract size: 100 ounces x 1.00 price unit = $100.00.
        "contract_value_per_unit_minor": exact_minor(
            Decimal(repr(raw["trade_contract_size"])) * 100, "contract size per price unit"
        ),
        "lot_step": volume_hundredths(raw["volume_step"]),
        "min_lot": volume_hundredths(raw["volume_min"]),
        # The broker's largest volume, for the sizing panel to SHOW (INSTR-1, owner's
        # ruling 2026-10-12). Reported as a fact like the two above; nothing here or in
        # the journal enforces it, and a size above it is still his to type.
        "max_lot": volume_hundredths(raw["volume_max"]),
        "currency_profit": str(raw["currency_profit"]),
        "account_currency": str(account_currency),
        # Which terminal said so. `instruments` is global and a confirmation is not, so the
        # journal stores this beside the row (migration 0010). Read from the same
        # `account_info()` call as the currency, under the same lock as the symbol: it cannot
        # name a login other than the one these figures came from.
        "account_login": int(account_login),
        # And which server that login is on (INSTR-1): a definition is per journal account,
        # and a login alone does not say whose. Same call, same lock, same guarantee.
        "server": server_name(account_server),
        # A tick worth more when it goes your way has no single value to store.
        "tick_value_symmetric": raw["trade_tick_value_profit"] == raw["trade_tick_value_loss"],
    }


def normalize_position(raw: Mapping[str, Any], digits: int) -> dict[str, Any]:
    ticket = raw["ticket"]
    if raw["type"] not in POSITION_DIRECTIONS:
        raise NormalizeError(f"position {ticket}: unknown type {raw['type']}")
    return {
        "ticket": f"POSITION:{int(ticket)}",
        "symbol": str(raw["symbol"]),
        "direction": POSITION_DIRECTIONS[raw["type"]],
        "volume_lots_hundredths": volume_hundredths(raw["volume"]),
        "price_scale": price_scale(digits),
        "entry_scaled": price_scaled(raw["price_open"], digits),
        "stop_scaled": optional_price_scaled(raw["sl"], digits),
        "target_scaled": optional_price_scaled(raw["tp"], digits),
    }
