"""The mechanical player's book (SIM-4, HAMRAH_SIM_SPEC.md §8): a second book on the played day, whose orders the SIM
journal's player places and whose bars the player itself asks for.

- **SIM-P1 - its own book, the same fill rules.** A `Book` of its own with its own login (the account's + 500 000) and
  tickets (500 000 into the start's million), filled by the very `apply_bar` and `expire_until` that fill the account's
  (`fills.py`, SIM-F1..F6): no second rule. Nothing of it reaches `/live`, `/deals`, `/snapshot`, the recorder's files
  or the exec acks; it is read only at `/sim/player/deals`, in `/deals`' shape, by the connector's own code.
- **SIM-P2 - its clock is the journal's.** `step(through)` applies the bars closed after its cursor up to `through`,
  and nothing else moves it: what the player did never depends on when the journal looked, or at which speed.
- **SIM-P3 - never past T.** A step to a bar not closed at T is refused, as is an order set up after T, or at or before
  the cursor (it would miss the bars already applied).
- **SIM-P4 - flat at 23:50.** A position still open at the first bar at or after 23:50 of the broker day it opened on is
  closed at that bar's open - the bid for a BUY, the bid plus the bar's spread for a SELL - moved by the slippage against
  it, before the bar is applied (the owner's ruling R4: the reference backtests' day end). Its deal says EXPERT.
- **SIM-P5 - limit orders, once.** An order is a BUY or SELL LIMIT at its price; the same id with the same figures is
  the same order (its ticket again), with other figures a refusal.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

from .bar_file import Bar, BarSeries
from .book import REASON_EXPERT, Book
from .fills import against, apply_bar, expire_until
from .market import MINUTE, SymbolSpec

WITHIN = 500_000  # the player's tickets, and its login's distance from the account's
DAY = 86_400
FLAT_SECOND = 23 * 3600 + 50 * 60
PLACE_KEYS = {"op", "id", "side", "price_scaled", "sl_scaled", "tp_scaled", "lots_hundredths", "setup", "expiry"}


@dataclass(frozen=True)
class PlayerOrder:
    id: str
    buy: bool
    price: int
    sl: int
    tp: int
    lots: int
    setup: int
    expiry: int


def flat_at(opened: int) -> int:
    """23:50 of the broker day a position opened on (SIM-P4)."""
    return opened - opened % DAY + FLAT_SECOND


class Player:
    def __init__(self, spec: SymbolSpec, balance_minor: int, login: int, series: BarSeries, spread_of: Callable[[int | None], int], slippage: int, start: int, start_index: int) -> None:
        book = Book(spec.name, spec.digits, spec.value_per_unit_minor, balance_minor)
        book.number_from(start_index, WITHIN)
        self.book = book
        self._spec = spec
        self.login = login
        self.started = start
        self.cursor = start - MINUTE  # no bar applied yet: the bar forming at the start is its first
        self.first_ticket = book.first_order(start_index, WITHIN)
        self._series = series
        self._spread_of = spread_of
        self._slippage = slippage
        self._orders: dict[str, tuple[PlayerOrder, int]] = {}

    def rewind(self, t: int) -> None:
        """The day sent back before anything traded (`world.advance`): the player starts again at T, with no order."""
        self.cursor = t - MINUTE
        self._orders.clear()

    def state(self, t: int) -> dict[str, Any]:
        return {"ok": True, "t": t, "started": self.started, "cursor": self.cursor, "first_ticket": self.first_ticket, "account": self.login, "symbol": self.book.symbol}

    def operate(self, t: int, request: Any) -> dict[str, Any]:
        """`{op: 'step', through}` or `{op: 'place', …}` at T: the answer, or `{error}` for a refusal."""
        if isinstance(request, dict) and request.get("op") == "step" and set(request) == {"op", "through"} and type(request["through"]) is int:
            refused = self.step(request["through"], t)
            return {"error": refused} if refused else {"ok": True, "cursor": self.cursor, "open": len(self.book.pendings) + len(self.book.positions)}
        order = _order_of(request)
        if isinstance(order, str):
            return {"error": order}
        placed = self.place(order, t)
        return {"error": placed} if isinstance(placed, str) else {"ok": True, "ticket": placed}

    def place(self, order: PlayerOrder, t: int) -> int | str:
        known = self._orders.get(order.id)
        if known is not None:
            return known[1] if known[0] == order else f"the order {order.id} was placed with other figures"
        if order.setup <= self.cursor or order.setup > t:
            return f"an order set up at {order.setup} must be after the player's last bar ({self.cursor}) and not after the clock ({t})"
        if order.expiry <= order.setup:
            return "an order expires after it is set up"
        spec = self._spec
        if order.lots < spec.min_lot or order.lots > spec.max_lot or order.lots % spec.lot_step != 0:
            return f"{order.lots} hundredths is not a volume {spec.name} takes (min {spec.min_lot}, max {spec.max_lot}, step {spec.lot_step})"
        stop_ok = order.sl == 0 or (order.sl < order.price if order.buy else order.sl > order.price)
        target_ok = order.tp == 0 or (order.tp > order.price if order.buy else order.tp < order.price)
        if not (stop_ok and target_ok):
            return "the stop and the target must lie on their sides of the price"
        pending = self.book.place(order.id, order.buy, "BUY_LIMIT" if order.buy else "SELL_LIMIT", order.price, order.sl, order.tp, order.lots, order.setup, order.expiry)
        self._orders[order.id] = (order, pending.ticket)
        return pending.ticket

    def step(self, through: int, t: int) -> str | None:
        if through % MINUTE != 0 or through + MINUTE > t:
            return f"the player steps to a bar closed by the clock ({t}): {through} is not one"
        for bar in self._series.between(self.cursor + 1, through):
            self._flat(bar)
            apply_bar(self.book, bar, self._spread_of(bar.spread), self._slippage)
        expire_until(self.book, through + MINUTE)
        self.cursor = max(self.cursor, through)
        return None

    def _flat(self, bar: Bar) -> None:
        for position in sorted(self.book.positions.values(), key=lambda p: p.ticket):
            if bar.time >= flat_at(position.opened):
                mark = bar.open if position.buy else bar.open + self._spread_of(bar.spread)
                self.book.close(position, against(not position.buy, mark, self._slippage), bar.time, REASON_EXPERT)


def _order_of(request: Any) -> PlayerOrder | str:
    if not isinstance(request, dict) or set(request) != PLACE_KEYS or request["op"] != "place":
        return f"a player's op is {{op: 'step', through}} or exactly {sorted(PLACE_KEYS)}"
    numbers = PLACE_KEYS - {"op", "id", "side"}
    if not isinstance(request["id"], str) or not 0 < len(request["id"]) <= 64 or request["side"] not in ("BUY", "SELL") \
            or any(type(request[key]) is not int or request[key] < 0 for key in numbers) \
            or request["price_scaled"] == 0 or request["lots_hundredths"] == 0:
        return "an order is an id, a side BUY or SELL, and whole numbers: a price and lots above 0, a stop and a target 0 or more"
    return PlayerOrder(request["id"], request["side"] == "BUY", request["price_scaled"], request["sl_scaled"], request["tp_scaled"],
                       request["lots_hundredths"], request["setup"], request["expiry"])
