"""What the simulated terminal knows at clock T (SIM-1), and the market a bar file gives.

A market answers for one instant `t` and never for a later one: that is the look-ahead rule made structural
(SIM-L, D-724). Two markets implement it - `BarFileMarket` here, which the owner plays, and `TapeMarket`
(`tape.py`), which replays a recording of the real connector for the contract test. The simulated terminal turns
either into the rows the MetaTrader5 package returns; the real connector's own code turns those into JSON.

Everything is held as the connector's integers. A float exists only at the terminal's edge, where MetaTrader's
own values are floats (`terminal.py`).
"""

from __future__ import annotations

from contextlib import AbstractContextManager, nullcontext
from dataclasses import dataclass
from typing import Any, Protocol

from .bar_file import BarSeries

MINUTE = 60


@dataclass(frozen=True)
class TerminalState:
    name: str
    build: int
    connected: bool


@dataclass(frozen=True)
class AccountState:
    number: int
    company: str
    server: str
    currency: str
    trade_mode: int  # ENUM_ACCOUNT_TRADE_MODE: 0 = DEMO
    balance_minor: int
    equity_minor: int


@dataclass(frozen=True)
class SymbolSpec:
    """A symbol as `GET /symbol` states it - the wire's integers, which both markets are configured in."""

    name: str
    digits: int
    value_per_unit_minor: int
    contract_value_per_unit_minor: int
    lot_step: int
    min_lot: int
    max_lot: int
    currency_profit: str
    tick_value_symmetric: bool


@dataclass(frozen=True)
class Quote:
    bid_scaled: int | None
    ask_scaled: int | None
    quote_time: int


@dataclass(frozen=True)
class WireBar:
    time: int
    high_scaled: int
    low_scaled: int
    # SIG-A engine (D-860): a bar's open and close, so the journal's condition engine runs on replayed bars by the same
    # code as on his live ones. None where the source never held them (a tape recorded before `ohlc=1`): the bar is then
    # served as before, and a read that needs them is refused by the connector - never answered with a guess.
    open_scaled: int | None = None
    close_scaled: int | None = None


class Market(Protocol):
    played_symbol: str
    spread_label: str
    first_time: int
    slippage_points: int

    def terminal(self, t: int) -> TerminalState: ...

    def account(self, t: int) -> AccountState: ...

    def spec(self, name: str) -> SymbolSpec | None: ...

    def quote(self, name: str, t: int) -> Quote | None: ...

    def bars(self, name: str, unix_from: int, unix_to: int, t: int) -> list[WireBar]: ...

    def is_live(self, name: str, t: int) -> bool: ...

    def recorder_files(self, t: int) -> dict[str, str]: ...

    def next_bar_after(self, t: int) -> int | None: ...

    def first_bar_from(self, t: int) -> int | None: ...

    def advance(self, t: int) -> None:
        """Brings what the account did up to `t` (SIM-2: `world.py`); a market with no account has nothing to bring."""

    def traded(self) -> bool:
        """True once anything was ordered or filled - then the clock may not be sent back."""

    def rows(self) -> dict[str, Any]:
        """The book's pending orders, positions, deals and order history, for the terminal (`terminal.py`)."""

    def position_profit(self, ticket: int, t: int) -> int: ...

    def trade(self, t: int, request: Any) -> dict[str, Any]:
        """The manual trade (SIM-2b): a market order at T's quote, or `{"error": ...}` saying why not."""

    def player_state(self, t: int) -> dict[str, Any]:
        """The mechanical player's book at T (SIM-4, `player.py`), or `{"error": ...}` with none."""

    def player_op(self, t: int, request: Any) -> dict[str, Any]:
        """A step or a place on the player's book (SIM-P2, SIM-P5), or `{"error": ...}` saying why not."""

    def reading_player(self) -> AbstractContextManager[None]:
        """While open, the terminal reads the player's book instead of the account's (`/sim/player/deals`)."""


class NoTrading:
    """What a market with no account answers: nothing ordered, nothing to bring forward (SIM-1's, a recording's)."""

    slippage_points = 0

    def advance(self, t: int) -> None:
        return None

    def traded(self) -> bool:
        return False

    def rows(self) -> dict[str, Any]:
        return {"pendings": [], "positions": [], "deals": [], "history": []}

    def position_profit(self, ticket: int, t: int) -> int:
        raise KeyError(ticket)

    def trade(self, t: int, request: Any) -> dict[str, Any]:
        return {"error": "this replay has no account to trade (a recording)"}

    def player_state(self, t: int) -> dict[str, Any]:
        return {"error": "this replay has no mechanical player (a recording)"}

    def player_op(self, t: int, request: Any) -> dict[str, Any]:
        return self.player_state(t)

    def reading_player(self) -> AbstractContextManager[None]:
        return nullcontext()


class BarFileMarket(NoTrading):
    """A historical day from a bar file (SIM-B1..B4), with no account of its own: `world.py` puts the book on it (SIM-2)."""

    def __init__(
        self,
        series: BarSeries,
        spec: SymbolSpec,
        account: AccountState,
        spread_fallback_points: int,
        has_spread: bool,
    ) -> None:
        self._series = series
        self._spec = spec
        self._account = account
        self._fallback = spread_fallback_points
        self.fallback_spread = spread_fallback_points
        self.played_symbol = spec.name
        self.spread_label = "file" if has_spread else f"constant={spread_fallback_points}"
        self.first_time = series.times[0]

    def terminal(self, t: int) -> TerminalState:
        return TerminalState(name="SIM Terminal", build=1, connected=True)

    def account(self, t: int) -> AccountState:
        return self._account

    def spec(self, name: str) -> SymbolSpec | None:
        return self._spec if name == self._spec.name else None

    def quote(self, name: str, t: int) -> Quote | None:
        """SIM-B3: on a bar forming at `t`, its open at its opening minute - the one price known at `t`. Between
        bars (a gap, a weekend), the last bar's close at its last second: a quote that ages, as a shut market's does."""
        if name != self._spec.name:
            return None
        bar = self._series.last_opened_by(t)
        if bar is None:
            return None
        forming = bar.time + MINUTE > t
        bid = bar.open if forming else bar.close
        spread = bar.spread if bar.spread is not None else self._fallback
        return Quote(bid_scaled=bid, ask_scaled=bid + spread, quote_time=bar.time if forming else bar.time + MINUTE - 1)

    def bars(self, name: str, unix_from: int, unix_to: int, t: int) -> list[WireBar]:
        """SIM-B2: bars opened by `t`; a closed one whole, the one forming at `t` as its open alone."""
        if name != self._spec.name:
            return []
        return [
            WireBar(bar.time, bar.high, bar.low, bar.open, bar.close) if bar.time + MINUTE <= t
            else WireBar(bar.time, bar.open, bar.open, bar.open, bar.open)
            for bar in self._series.between(unix_from, min(unix_to, t))
        ]

    def is_live(self, name: str, t: int) -> bool:
        bar = self._series.last_opened_by(t)
        return name == self._spec.name and bar is not None and bar.time + MINUTE > t

    def recorder_files(self, t: int) -> dict[str, str]:
        return {}

    def next_bar_after(self, t: int) -> int | None:
        return self._series.next_bar_after(t)

    def first_bar_from(self, t: int) -> int | None:
        return self._series.first_bar_from(t)
