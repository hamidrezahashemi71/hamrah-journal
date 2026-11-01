"""The simulated account's book: pending orders, positions, deals, the order history and the balance (SIM-2, D-745).

What MetaTrader holds for one account, kept as the connector's integers - scaled prices, lots in hundredths, money in
minor units - and turned into MetaTrader's float rows only by `terminal.py`. Nothing here judges a request (that is
`ea_rules.py`) or reads a bar (that is `fills.py`); it records what happened, at the broker-clock second it happened.

- **Numbering as MetaTrader's**: an order and the position it opens share a ticket (a position's id is its opening
  order's), and closing a position is an order of its own, filled at once, which the closing deal names. Deals have
  their own counter. Every row carries its broker time; `time_msc` orders events within one second.
- **Profit is the journal's arithmetic** (`loss_to_stop_minor`, held to `riskForVolumeMinor` by a test), signed by
  the side: the balance moves only by a closing deal's profit. Commission, swap and fee are 0 in SIM.
- **The recorder's lines** (SIM-R1): a `POSITION` line when a position opens, an `EXIT` line when it closes, per
  broker day, as `HamrahRecorder.mq5` writes them.
"""

from __future__ import annotations

from dataclasses import dataclass, field

from .ea_rules import ORDER_TYPE_NUMBERS, loss_to_stop_minor, price_text

# ENUM_ORDER_STATE / ENUM_DEAL_ENTRY / ENUM_DEAL_REASON, the numbers the connector maps to words.
PLACED, CANCELED, FILLED, EXPIRED = 1, 2, 4, 6
DEAL_BUY, DEAL_SELL = 0, 1
ENTRY_IN, ENTRY_OUT = 0, 1
REASON_CLIENT, REASON_EXPERT, REASON_SL, REASON_TP = 0, 3, 4, 5
FIRST_ORDER, FIRST_DEAL = 5_000_001, 7_000_001
# Each start of the replay in one folder numbers from its own million (SIM-3, data-integrity-reviewer): a restart is a
# fresh book (D-746), but the SIM journal keeps its cards by ticket, so a second day's 5000001 would be the first's.
TICKETS_PER_START = 1_000_000


@dataclass
class Pending:
    ticket: int
    request_id: str
    buy: bool
    type_name: str
    price: int
    sl: int
    tp: int
    lots: int
    setup: int
    expiry: int


@dataclass
class Position:
    ticket: int
    buy: bool
    lots: int
    price: int
    sl: int
    tp: int
    opened: int
    request_id: str | None


@dataclass(frozen=True)
class Deal:
    ticket: int
    order: int
    position_id: int
    buy: bool
    entry: int
    price: int
    lots: int
    profit_minor: int
    time: int
    time_msc: int
    reason: int


@dataclass(frozen=True)
class HistoryOrder:
    ticket: int
    type: int
    state: int
    setup: int
    done: int
    position_id: int
    lots: int
    price_open: int
    sl: int
    tp: int


@dataclass(frozen=True)
class Event:
    kind: str
    time_msc: int
    position: int
    deal: int
    sl: int
    tp: int


@dataclass
class Book:
    symbol: str
    digits: int
    value_per_unit_minor: int
    balance_minor: int
    pendings: dict[int, Pending] = field(default_factory=dict)
    positions: dict[int, Position] = field(default_factory=dict)
    deals: list[Deal] = field(default_factory=list)
    history: list[HistoryOrder] = field(default_factory=list)
    events: list[Event] = field(default_factory=list)
    _next_order: int = FIRST_ORDER
    _next_deal: int = FIRST_DEAL
    _msc: dict[int, int] = field(default_factory=dict)

    def number_from(self, start_index: int, within: int = 0) -> None:
        """The n-th start of the replay in this folder: its orders and deals from n million on, never an earlier start's -
        `within` that million for a second book of the same start (the mechanical player's, SIM-P1)."""
        self._next_order = FIRST_ORDER + start_index * TICKETS_PER_START + within
        self._next_deal = FIRST_DEAL + start_index * TICKETS_PER_START + within

    def first_order(self, start_index: int, within: int = 0) -> int:
        return FIRST_ORDER + start_index * TICKETS_PER_START + within

    def empty(self) -> bool:
        return not (self.pendings or self.positions or self.deals or self.history)

    def _order_ticket(self) -> int:
        self._next_order += 1
        return self._next_order - 1

    def _stamp(self, t: int) -> int:
        """`t` in milliseconds, one more for each event already at that second - so deals and lines keep their order."""
        n = self._msc.get(t, 0)
        self._msc[t] = n + 1
        return t * 1000 + n

    def profit_of(self, buy: bool, entry: int, exit_: int, lots: int) -> int:
        magnitude = loss_to_stop_minor(entry, exit_, lots, self.value_per_unit_minor, self.digits)
        gained = exit_ > entry if buy else exit_ < entry
        return magnitude if gained else -magnitude

    def floating_minor(self, bid: int | None, ask: int | None) -> int:
        total = 0
        for position in self.positions.values():
            mark = bid if position.buy else ask
            if mark is not None:
                total += self.profit_of(position.buy, position.price, mark, position.lots)
        return total

    def place(self, request_id: str, buy: bool, type_name: str, price: int, sl: int, tp: int, lots: int, setup: int, expiry: int) -> Pending:
        pending = Pending(self._order_ticket(), request_id, buy, type_name, price, sl, tp, lots, setup, expiry)
        self.pendings[pending.ticket] = pending
        return pending

    def finish(self, pending: Pending, state: int, t: int) -> None:
        """A pending order out of the book without a fill: removed by a cancel, or expired."""
        del self.pendings[pending.ticket]
        self.history.append(HistoryOrder(
            pending.ticket, ORDER_TYPE_NUMBERS[pending.type_name], state, pending.setup, t, 0, pending.lots, pending.price, pending.sl, pending.tp,
        ))

    def fill(self, pending: Pending, price: int, t: int) -> Position:
        del self.pendings[pending.ticket]
        self.history.append(HistoryOrder(
            pending.ticket, ORDER_TYPE_NUMBERS[pending.type_name], FILLED, pending.setup, t, pending.ticket, pending.lots, pending.price, pending.sl, pending.tp,
        ))
        return self._open(pending.ticket, pending.buy, pending.lots, price, pending.sl, pending.tp, t, pending.request_id, REASON_EXPERT)

    def market(self, buy: bool, lots: int, price: int, sl: int, tp: int, t: int) -> Position:
        """A market order, filled at once - the manual trade (SIM-2b): no request, so the journal sees it as «دستی»."""
        ticket = self._order_ticket()
        self.history.append(HistoryOrder(ticket, DEAL_BUY if buy else DEAL_SELL, FILLED, t, t, ticket, lots, 0, sl, tp))
        return self._open(ticket, buy, lots, price, sl, tp, t, None, REASON_CLIENT)

    def _open(self, ticket: int, buy: bool, lots: int, price: int, sl: int, tp: int, t: int, request_id: str | None, reason: int) -> Position:
        position = Position(ticket, buy, lots, price, sl, tp, t, request_id)
        self.positions[ticket] = position
        msc = self._stamp(t)
        self.deals.append(Deal(self._deal_ticket(), ticket, ticket, buy, ENTRY_IN, price, lots, 0, t, msc, reason))
        self.events.append(Event("POSITION", msc, ticket, 0, sl, tp))
        return position

    def close(self, position: Position, price: int, t: int, reason: int) -> Deal:
        """The position closed whole at `price`: a closing market order, its deal, the profit into the balance."""
        del self.positions[position.ticket]
        order = self._order_ticket()
        self.history.append(HistoryOrder(order, DEAL_SELL if position.buy else DEAL_BUY, FILLED, t, t, position.ticket, position.lots, 0, 0, 0))
        profit = self.profit_of(position.buy, position.price, price, position.lots)
        self.balance_minor += profit
        msc = self._stamp(t)
        deal = Deal(self._deal_ticket(), order, position.ticket, not position.buy, ENTRY_OUT, price, position.lots, profit, t, msc, reason)
        self.deals.append(deal)
        self.events.append(Event("EXIT", msc, position.ticket, deal.ticket, position.sl, position.tp))
        return deal

    def _deal_ticket(self) -> int:
        self._next_deal += 1
        return self._next_deal - 1

    def event_line(self, event: Event, login: int) -> str:
        sl, tp = (price_text(value, self.digits) for value in (event.sl, event.tp))
        return f"v1,{event.kind},{event.time_msc},{login},{event.position},{event.deal},{self.symbol},{sl},{tp}"
