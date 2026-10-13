"""Pure conversion of a symbol's last quote into the journal's integers (PLAN-1).

The journal shows him, beside a price he typed off another chart, how far that
price is from the broker's own Bid and Ask - so a difference between TradingView
and MetaTrader is seen before a plan is saved. That is all a quote is used for:
it is a number on a form, **never stored and never an input to anything stored**
(ADDENDUM_live_quotes.md section 3).

**No new MetaTrader function is called for it.** The two prices and the time of
the last quote are fields of the same `symbol_info` answer the specification is
already read from; this module converts three of them and nothing else.

Two things the journal must be able to tell, and so two things are sent with the
prices rather than decided here:

- **when the quote is from** - the `time` field, the broker's wall clock written
  as if it were UTC, verbatim (D-275). On a closed market it is hours old while
  the prices still stand; the journal measures its age and shows nothing for a
  quote that is not fresh. This connector never converts a stamp or names a zone.
- **whose it is** - the login and the server, read from the same `account_info`
  call under the same lock, so a quote cannot be shown beside another account's
  definition of the symbol.

A side MetaTrader has no price for is reported as 0.0. That is absence, and it
leaves this module as null - never as a price of zero.

This module must stay importable without the MetaTrader5 package.
"""

from __future__ import annotations

from typing import Any, Mapping

from .normalize import NormalizeError, optional_price_scaled, price_scale, server_name


def normalize_quote(raw: Mapping[str, Any], account_login: int, account_server: Any) -> dict[str, Any]:
    """The last quote of one symbol. A price off the symbol's own grid is refused, never rounded."""
    digits = int(raw["digits"])
    bid = optional_price_scaled(float(raw["bid"]), digits)
    ask = optional_price_scaled(float(raw["ask"]), digits)
    if bid is not None and ask is not None and ask < bid:
        raise NormalizeError(f"quote of {raw['symbol']!r}: ask {ask} is below bid {bid}")
    return {
        "symbol": str(raw["symbol"]),
        "price_scale": price_scale(digits),
        "bid_scaled": bid,
        "ask_scaled": ask,
        "quote_time": int(raw["time"]),
        "account_login": int(account_login),
        "server": server_name(account_server),
    }
