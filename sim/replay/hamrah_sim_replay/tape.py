"""A recording of the real connector, as the market at clock T (the contract test's market, D-730).

`server/sim/replay-contract.test.ts` holds the replay to what the real connector answered on a real day. A bar
file cannot reproduce that day bit for bit - its quotes are ticks every five seconds - so the test drives the
replay with this market: the terminal's state at T is what the recording last showed of it by T (SIM-K5). The
terminal, the connector's code, the HTTP surface, the cut at T and the fake recorder are the ones the owner plays
through; only where the state comes from differs.

Each recorded answer is turned back into terminal state - a quote into `symbol_info`'s Bid, Ask and time, a bars
answer into M1 rows, an account into `account_info` - and the real connector converts it again. A recording that
holds a position, an order or a deal is refused: inverting those is SIM-2's.
"""

from __future__ import annotations

import json
from bisect import bisect_right
from dataclasses import dataclass
from typing import Any

from .market import AccountState, NoTrading, Quote, SymbolSpec, TerminalState, WireBar

TRADE_MODES = {"DEMO": 0, "CONTEST": 1, "REAL": 2}


class TapeError(ValueError):
    """The recording cannot be replayed as a market."""


@dataclass(frozen=True)
class _Answer:
    clock: int
    path: str
    query: str
    body: Any


def _answers(text: str) -> list[_Answer]:
    found: list[_Answer] = []
    for number, line in enumerate(text.splitlines(), start=1):
        if line.strip() == "":
            continue
        exchange = json.loads(line)
        if exchange.get("v") != 1 or exchange.get("clock_unix") is None:
            raise TapeError(f"line {number}: not a clocked exchange")
        if exchange["status"] == 200:
            found.append(_Answer(int(exchange["clock_unix"]), exchange["path"], exchange["query"], json.loads(exchange["body"])))
    return sorted(found, key=lambda answer: answer.clock)


def _latest(answers: list[_Answer], t: int) -> _Answer | None:
    index = bisect_right([answer.clock for answer in answers], t)
    return answers[index - 1] if index > 0 else None


class TapeMarket(NoTrading):
    def __init__(self, text: str) -> None:
        answers = _answers(text)
        if not answers:
            raise TapeError("the recording holds no answer")
        self._by_path: dict[str, list[_Answer]] = {}
        for answer in answers:
            self._by_path.setdefault(answer.path, []).append(answer)
        for path in ("/snapshot", "/live", "/deals"):
            for answer in self._by_path.get(path, []):
                body = answer.body
                if body.get("positions") or body.get("orders") or body.get("deals") or body.get("balance_deals"):
                    raise TapeError(f"the recording's {path} at {answer.clock} holds trades; replaying them is SIM-2's")
        for answer in self._by_path.get("/recorder-events", []):
            if any("text" not in file for file in answer.body["files"]):
                raise TapeError(f"the recording's /recorder-events at {answer.clock} holds an unreadable file")
        symbols = self._by_path.get("/symbol", [])
        if not symbols or "/snapshot" not in self._by_path:
            raise TapeError("the recording has no /symbol or no /snapshot to build the terminal from")
        self._specs = {answer.body["symbol"]: _spec(answer.body) for answer in symbols}
        self.played_symbol = symbols[0].body["symbol"]
        self.spread_label = "tape"
        self.first_time = answers[0].clock

    def _at(self, path: str, t: int) -> _Answer | None:
        answers = self._by_path.get(path, [])
        return _latest(answers, t) or (answers[0] if answers else None)

    def terminal(self, t: int) -> TerminalState:
        snapshot = self._at("/snapshot", t)
        assert snapshot is not None  # checked when the tape was read
        terminal = snapshot.body["terminal"]
        return TerminalState(str(terminal["name"]), int(terminal["build"]), bool(terminal["connected"]))

    def account(self, t: int) -> AccountState:
        stated = [answer for answer in (_latest(self._by_path.get(path, []), t) for path in ("/snapshot", "/deals")) if answer]
        full = max(stated, key=lambda answer: answer.clock) if stated else self._at("/snapshot", t)
        assert full is not None
        account = full.body["account"]
        live = self._at("/live", t)
        equity = live.body["account"]["equity_minor"] if live is not None else account["balance_minor"]
        return AccountState(
            number=int(account["number"]), company=str(account["company"]), server=str(account["server"]),
            currency=str(account["currency"]), trade_mode=TRADE_MODES[account["trade_mode"]],
            balance_minor=int(account["balance_minor"]), equity_minor=int(equity),
        )

    def spec(self, name: str) -> SymbolSpec | None:
        return self._specs.get(name)

    def quote(self, name: str, t: int) -> Quote | None:
        quotes = [answer for answer in self._by_path.get("/quote", []) if answer.body["symbol"] == name]
        answer = _latest(quotes, t)
        if answer is None:
            return None
        return Quote(answer.body["bid_scaled"], answer.body["ask_scaled"], int(answer.body["quote_time"]))

    def bars(self, name: str, unix_from: int, unix_to: int, t: int) -> list[WireBar]:
        known: dict[int, WireBar] = {}
        for answer in self._by_path.get("/bars", []):
            if answer.clock > t or answer.body["symbol"] != name:
                continue
            for bar in answer.body["bars"]:
                first, close = bar.get("open_scaled"), bar.get("close_scaled")
                known[int(bar["time"])] = WireBar(
                    int(bar["time"]), int(bar["high_scaled"]), int(bar["low_scaled"]),
                    None if first is None else int(first), None if close is None else int(close),
                )
        return [known[time] for time in sorted(known) if unix_from <= time <= min(unix_to, t)]

    def is_live(self, name: str, t: int) -> bool:
        return True

    def recorder_files(self, t: int) -> dict[str, str]:
        answer = _latest(self._by_path.get("/recorder-events", []), t)
        return {} if answer is None else {file["name"]: file["text"] for file in answer.body["files"]}

    def next_bar_after(self, t: int) -> int | None:
        return None

    def first_bar_from(self, t: int) -> int | None:
        return None


def _spec(body: dict[str, Any]) -> SymbolSpec:
    return SymbolSpec(
        name=str(body["symbol"]), digits=len(str(body["price_scale"])) - 1,
        value_per_unit_minor=int(body["value_per_unit_minor"]),
        contract_value_per_unit_minor=int(body["contract_value_per_unit_minor"]),
        lot_step=int(body["lot_step"]), min_lot=int(body["min_lot"]), max_lot=int(body["max_lot"]),
        currency_profit=str(body["currency_profit"]), tick_value_symmetric=bool(body["tick_value_symmetric"]),
    )
