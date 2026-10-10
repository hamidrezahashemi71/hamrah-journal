"""What the terminal holds right now, for the journal's live risk guard (5L-A).

Pure conversion, importable without the MetaTrader5 package - the same rules as
`normalize.py`, whose functions it uses: every figure is converted exactly or the
whole read is refused, never rounded.

**No new MetaTrader function.** `account_info()` and `positions_get()` already
return every field read here; `/snapshot` simply never passed these on, and it
keeps its shape so that an older journal still reads it. The allow-list is
unchanged.

Fields are read by attribute or by a plain key, one name at a time. None of the
names below carries a fragment the read-only guard refuses (R5) - each was run
through the guard before this file was written.
"""

from __future__ import annotations

from typing import Any, Mapping

from .normalize import NormalizeError, normalize_position, signed_minor


def live_account(raw: Any) -> dict[str, Any]:
    """The account's balance and its equity, as integers of minor units.

    Equity is the balance with every open position's floating profit and swap in
    it - the figure a daily loss "including floating P/L" is measured from. Read
    and compared by the journal, never stored there (D-003).
    """
    number = int(raw.login)
    return {
        "number": number,
        "currency": str(raw.currency),
        "balance_minor": signed_minor(raw.balance, f"account {number} balance"),
        "equity_minor": signed_minor(raw.equity, f"account {number} equity"),
    }


def live_position(raw: Mapping[str, Any], digits: int) -> dict[str, Any]:
    """An open position as the snapshot gives it, plus what the guard needs:
    its floating profit, its swap, and when it was opened.

    The opening time crosses unconverted, as whole seconds on the broker's own
    clock - exactly as a deal's stamp does. The connector claims no zone.
    """
    ticket = raw["ticket"]
    opened = int(raw["time"])
    if opened <= 0:
        raise NormalizeError(f"position {ticket}: no opening time")
    return {
        **normalize_position(raw, digits),
        "profit_minor": signed_minor(raw["profit"], f"position {ticket} profit"),
        "swap_minor": signed_minor(raw["swap"], f"position {ticket} swap"),
        "opened_broker_time_unix": opened,
    }
