"""HamrahExecutor's answer and heartbeat files, byte for byte (SIM-2, SIM-R4, D-744): `ExecFormatAck`,
`ExecAckOrder` and `ExecFormatHeartbeat` of `executor/HamrahExecutorCore.mqh`. The rules that decide what an answer
says are `ea_rules.py`; this only writes it, in the one key order the journal's `parseAck` reads.
"""

from __future__ import annotations

from dataclasses import dataclass

from .ea_rules import MAGIC, VERSION, Order, broker_text, lots_text, price_text


@dataclass(frozen=True)
class Ack:
    id: str
    status: str
    at_broker: int
    order: str = ""
    position: str = ""
    type: str = ""
    price: str = ""
    sl: str = ""
    tp: str = ""
    lots: str = ""
    code: str = ""
    reason: str = ""


def order_ack(id_: str, status: str, at: int, order: Order, digits: int, code: int, ticket: str = "") -> Ack:
    """`ExecAckOrder`: WOULD_PLACE and PLACED carry the order as it was normalised, and the retcode."""
    return Ack(
        id=id_, status=status, at_broker=at, order=ticket, type=order.type_name, price=price_text(order.price, digits),
        sl=price_text(order.sl, digits), tp=price_text(order.tp, digits), lots=lots_text(order.lots_hundredths), code=str(code),
    )


def format_ack(a: Ack) -> str:
    """`ExecFormatAck`: the keys in their one order, each only when it has a value, `end=1` last."""
    text = f"v=1\nid={a.id}\nstatus={a.status}\n"
    pairs = (("order", a.order), ("position", a.position), ("type", a.type), ("price", a.price), ("sl", a.sl), ("tp", a.tp),
             ("lots", a.lots), ("code", a.code), ("reason", a.reason))
    for key, value in pairs:
        if value != "":
            text += f"{key}={value}\n"
    return text + f"at_broker={broker_text(a.at_broker)}\nend=1\n"


def format_heartbeat(login: int, enabled: bool, now: int) -> str:
    """`ExecFormatHeartbeat`, with the simulator's mode: `SIM`, never DRY_RUN or LIVE (D-744).

    `trade_allowed=1` always: the simulator has no «Algo Trading» button to be off (EA 1.01, WRAP-3-LIVE item 1, D-761).
    """
    return f"v=1\nlogin={login}\nmode=SIM\nenabled={'1' if enabled else '0'}\ntrade_allowed=1\nmagic={MAGIC}\nversion={VERSION}\nat_broker={broker_text(now)}\nend=1\n"
