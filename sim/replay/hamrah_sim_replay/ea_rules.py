"""HamrahExecutor's rules, in the replay's integers (SIM-2, SIM-R4, D-744).

A port of `executor/HamrahExecutorCore.mqh` - `ExecParseRequest`, `ExecCheckPlace`, `ExecCheckCancel` - so the
simulator answers a request exactly as his EA would; the answer's file is `ea_files.py`. Pure: text and numbers
in, a code out. The journal's side of the contract is `shared/executor/protocol.ts`; the
EA's self-test output (`executor/tests/selftest-output/`) is what holds this port to the EA, byte for byte.

Integers throughout, where the EA has doubles: a price is the symbol's scaled integer, rounded half away from zero
to its digits as `ExecOnTick` rounds it; lots are hundredths, floored to the step as the EA floors them; money is
minor units. The one input the EA reads differently here is a request's age: the EA measures `created_broker`
against its own clock, the replay against the request file's real age (`executor.py`, D-744).
"""

from __future__ import annotations

import calendar
import re
import time
from dataclasses import dataclass
from decimal import ROUND_FLOOR, ROUND_HALF_UP, Decimal, InvalidOperation

STALE_SECONDS = 30
MAGIC = 26102201
VERSION = "1.01"
RETCODE_DONE = 10009  # TRADE_RETCODE_DONE: what an order sent or removed answers on a demo server

# The request's keys as the EA lists them (`ExecParseRequest`'s `allowed`), one string split - as the EA does it.
REQUEST_KEYS = "op,id,plan,login,symbol,side,entry,sl,tp,lots,expires_broker,created_broker,token,target,reason".split(",")
CANCEL_REASONS = ("OWNER", "PLAN_CLOSED", "GATE_R1", "GATE_R6", "GATE_R29", "GATE_R9", "DAY_END")
ORDER_TYPE_NUMBERS = {"BUY_LIMIT": 2, "SELL_LIMIT": 3, "BUY_STOP": 4, "SELL_STOP": 5}

# Pattern strings, matched with `re.fullmatch` - the connector's guard (R4) refuses re's pattern builder by name.
_ID = r"[0-9a-z]{8}"
_LOGIN = r"[0-9]{1,18}"
_DECIMAL = r"[0-9]+(\.[0-9]+)?"
_TIME = r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}"
_UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
_TOKEN = r"[A-Za-z0-9_-]{16,64}"
_SYMBOL = r"[A-Za-z0-9._#+-]{1,31}"


def _is(pattern: str, value: str) -> bool:
    return re.fullmatch(pattern, value) is not None


@dataclass(frozen=True)
class Request:
    """A request read back: every key of the grammar, `""` where the file has none."""

    op: str = ""
    id: str = ""
    plan: str = ""
    login: str = ""
    symbol: str = ""
    side: str = ""
    entry: str = ""
    sl: str = ""
    tp: str = ""
    lots: str = ""
    expires_broker: str = ""
    created_broker: str = ""
    token: str = ""
    target: str = ""
    reason: str = ""


ABSENT = "ABSENT"
BAD = "BAD"


def parse_request(text: str) -> Request | str:
    """`ExecParseRequest`: a request, `ABSENT` (no `end=1` - still being written) or `BAD` (BAD_FILE)."""
    if len(text) < 6 or not text.endswith("end=1\n"):
        return ABSENT
    lines = text[:-1].split("\n")
    if len(lines) < 2 or lines[0] != "v=1" or lines[-1] != "end=1":
        return BAD
    fields: dict[str, str] = {}
    for line in lines[1:-1]:
        at = line.find("=")
        if at <= 0:
            return BAD
        key, value = line[:at], line[at + 1:]
        if key not in REQUEST_KEYS or key in fields or value == "" or "\r" in value:
            return BAD
        fields[key] = value
    r = Request(**fields)
    if r.op not in ("PLACE", "CANCEL", "CANCEL_ALL") or not _is(_ID, r.id) or not _is(_LOGIN, r.login) \
            or not _is(_TIME, r.created_broker) or not _is(_TOKEN, r.token):
        return BAD
    if r.op == "PLACE":
        ok = len(fields) == 13 and _is(_UUID, r.plan) and _is(_SYMBOL, r.symbol) and r.side in ("BUY", "SELL") \
            and all(_is(_DECIMAL, value) for value in (r.entry, r.sl, r.tp, r.lots)) and _is(_TIME, r.expires_broker)
        return r if ok else BAD
    if r.reason not in CANCEL_REASONS:
        return BAD
    if r.op == "CANCEL":
        return r if len(fields) == 7 and _is(_ID, r.target) else BAD
    return r if len(fields) == 6 else BAD


def broker_seconds(text: str) -> int:
    """`YYYY-MM-DDTHH:MM:SS` on the broker's clock as broker-clock seconds (SIM-K1)."""
    return calendar.timegm(time.strptime(text, "%Y-%m-%dT%H:%M:%S"))


def broker_text(seconds: int) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(seconds))


def on_tick(text: str, digits: int) -> int:
    """`ExecOnTick(StringToDouble(text))` at a tick of one point: the scaled price, half away from zero."""
    try:
        return int(Decimal(text).scaleb(digits).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    except InvalidOperation:
        return 0


def price_text(scaled: int, digits: int) -> str:
    return f"{Decimal(scaled).scaleb(-digits):.{digits}f}"


def lots_text(hundredths: int) -> str:
    return f"{Decimal(hundredths).scaleb(-2):.2f}"


def loss_to_stop_minor(entry: int, stop: int, lots_hundredths: int, value_per_unit_minor: int, digits: int) -> int:
    """The money between two prices - `riskForVolumeMinor` (`shared/risk.ts`): Math.round of the exact quotient."""
    numerator = abs(entry - stop) * lots_hundredths * value_per_unit_minor
    divisor = 10 ** digits * 100
    return (2 * numerator + divisor) // (2 * divisor)


@dataclass(frozen=True)
class Symbol:
    name: str
    digits: int
    value_per_unit_minor: int
    lot_step: int
    min_lot: int
    max_lot: int


@dataclass(frozen=True)
class Config:
    token: str
    login: int
    enabled: bool
    max_lots_hundredths: int
    max_risk_bp: int
    max_pendings: int
    stops_level_points: int = 0


@dataclass(frozen=True)
class State:
    now: int
    age_seconds: int
    own_pendings: int
    killed: bool
    already_processed: bool
    bid: int | None
    ask: int | None
    equity_minor: int


@dataclass(frozen=True)
class Order:
    type_name: str
    price: int
    sl: int
    tp: int
    lots_hundredths: int
    expiry: int


def choose_type(side: str, entry: int, bid: int, ask: int, gap: int) -> str:
    """`ExecChooseType`: BUY under Ask a limit, over it a stop; SELL over Bid a limit, under it a stop; else none."""
    if side == "BUY":
        return "BUY_LIMIT" if entry < ask - gap else "BUY_STOP" if entry > ask + gap else ""
    return "SELL_LIMIT" if entry > bid + gap else "SELL_STOP" if entry < bid - gap else ""


def _common(r: Request, cfg: Config, st: State) -> str:
    if cfg.token == "" or r.token != cfg.token:
        return "BAD_TOKEN"
    if int(r.login) != cfg.login:
        return "WRONG_LOGIN"
    if st.age_seconds > STALE_SECONDS:
        return "STALE"
    if st.already_processed:
        return "DUPLICATE_ID"
    return ""


def check_place(r: Request, cfg: Config, st: State, symbol: Symbol | None) -> tuple[str, Order | None]:
    """`ExecCheckPlace`, spec 4.2 in its order: `("", order)` when it may go, else `(code, None)`."""
    code = _common(r, cfg, st)
    if code:
        return code, None
    if symbol is None or r.symbol != symbol.name or st.bid is None or st.ask is None or st.bid <= 0 or st.ask <= 0:
        return "UNKNOWN_SYMBOL", None
    digits = symbol.digits
    price, sl, tp = (on_tick(text, digits) for text in (r.entry, r.sl, r.tp))
    buy = r.side == "BUY"
    if sl <= 0:
        return "NO_SL", None
    if tp <= 0:
        return "NO_TP", None
    if (sl >= price) if buy else (sl <= price):
        return "SL_WRONG_SIDE", None
    if (tp <= price) if buy else (tp >= price):
        return "TP_WRONG_SIDE", None
    type_name = choose_type(r.side, price, st.bid, st.ask, cfg.stops_level_points)
    if type_name == "":
        return "TOO_CLOSE", None
    asked = Decimal(r.lots).scaleb(2)
    steps = (asked / symbol.lot_step).to_integral_value(rounding=ROUND_FLOOR)
    lots = int(steps) * symbol.lot_step
    if lots < symbol.min_lot or lots > symbol.max_lot or lots <= 0:
        return "LOTS_INVALID", None
    if cfg.max_lots_hundredths <= 0 or lots > cfg.max_lots_hundredths or lots > asked:
        return "LOTS_ABOVE_MAX", None
    loss = loss_to_stop_minor(price, sl, lots, symbol.value_per_unit_minor, digits)
    if st.equity_minor <= 0 or loss * 10_000 > st.equity_minor * cfg.max_risk_bp:
        return "RISK_ABOVE_MAX", None
    if st.own_pendings >= cfg.max_pendings:
        return "MAX_PENDINGS", None
    expiry = broker_seconds(r.expires_broker)
    if expiry <= st.now:
        return "EXPIRY_INVALID", None
    if not cfg.enabled or st.killed:
        return "DISABLED", None
    return "", Order(type_name, price, sl, tp, lots, expiry)


def check_cancel(r: Request, cfg: Config, st: State) -> str:
    """`ExecCheckCancel`: the codes a cancel can have, in the same order. "" = carry it out."""
    code = _common(r, cfg, st)
    if code:
        return code
    return "DISABLED" if not cfg.enabled or st.killed else ""
