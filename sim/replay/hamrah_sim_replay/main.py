"""python sim/replay/run.py (--config <sim-replay.json> | --tape <recording.jsonl>) --recorder-folder <dir> [--port N]
                            [--exec-folder <dir> --token-file <SIM journal>/secrets/executor.json]
       python sim/replay/run.py --list-days <bar file> --digits N      (SIM-3: the days it holds, one JSON line; serves nothing)

Starts the replay connector on 127.0.0.1 (SIM-1). The order is the safety property, so it is written out:

1. read the market (a bar-file day by `--config`, or a recording by `--tape`) and refuse a port or a recorder
   folder of the real one's (`guard.py`);
2. install the simulated terminal as `MetaTrader5` - **before** anything imports the connector;
3. import the connector and check its `mt5` is that terminal, or refuse;
4. serve, and say on stdout, as one JSON line, the port it listens on (`--port 0` takes a free one).
"""

from __future__ import annotations

import argparse
import calendar
import json
import os
import sys
import time
from pathlib import Path
from typing import Any

from .bar_file import BarSeries, read_bar_text
from .clock import DAY, SESSION_OPENS, Clock
from .guard import Refused, assert_simulated, refusals
from .executor import ExecFolder
from .market import AccountState, BarFileMarket, Market, SymbolSpec
from .world import SimWorld
from .recorder import FakeRecorder, RecorderLoop
from .tape import TapeMarket
from .terminal import make_terminal

DEFAULT_PORT = 18823
CONFIG_KEYS = {"v", "bars", "day", "broker_offset_minutes", "spread_points_fallback", "account", "symbol"}
# SIM-2, optional so a SIM-1 config still plays: the slippage (SIM-F6) and the EA's limits - its defaults when absent.
OPTIONAL_KEYS = {"slippage_points", "executor", "hide_dates"}
EXECUTOR_KEYS = {"max_lots_hundredths", "max_risk_bp", "max_pendings"}
EA_DEFAULTS = {"max_lots_hundredths": 20, "max_risk_bp": 100, "max_pendings": 2}
ACCOUNT_KEYS = {"number", "server", "company", "currency", "balance_minor"}
SYMBOL_KEYS = {
    "name", "digits", "value_per_unit_minor", "contract_value_per_unit_minor", "lot_step", "min_lot", "max_lot",
    "currency_profit", "tick_value_symmetric",
}


def _exactly(value: Any, keys: set[str], what: str) -> dict[str, Any]:
    if not isinstance(value, dict) or set(value) != keys:
        raise Refused(f"{what} must hold exactly {sorted(keys)}")
    return value


def _bar_day(config: dict[str, Any]) -> tuple[BarFileMarket, BarSeries, int, int]:
    """The market, its bars, its starting clock and the broker offset, from a SIM replay config."""
    _exactly({key: value for key, value in config.items() if key not in OPTIONAL_KEYS}, CONFIG_KEYS, "the replay config")
    if config["v"] != 1:
        raise Refused("the replay config is not version 1")
    symbol = SymbolSpec(**_exactly(config["symbol"], SYMBOL_KEYS, "the config's symbol"))
    raw_account = _exactly(config["account"], ACCOUNT_KEYS, "the config's account")
    account = AccountState(**raw_account, trade_mode=0, equity_minor=raw_account["balance_minor"])
    path = Path(config["bars"])
    text = path.read_text(encoding="ascii")
    bars = read_bar_text(text, symbol.digits)
    has_spread = bars[0].spread is not None
    series = BarSeries(bars)
    market = BarFileMarket(series, symbol, account, int(config["spread_points_fallback"]), has_spread)
    year, month, day = (int(part) for part in str(config["day"]).split("-"))
    midnight = calendar.timegm((year, month, day, 0, 0, 0))
    first = series.first_bar_from(midnight)
    if first is None or first >= midnight + DAY:
        raise Refused(f"the bar file {path} holds no bar on {config['day']}")
    # SIM-K3: paused at 01:00 of the day - or at its first bar, when nothing was quoted by 01:00.
    opens = midnight + SESSION_OPENS
    start = opens if series.last_opened_by(opens) is not None else first
    return market, series, start, int(config["broker_offset_minutes"])


def _limits(value: Any) -> dict[str, int]:
    """The EA's MaxLots / MaxRiskPct / MaxPendings, as the simulator's integers: hundredths, basis points, a count."""
    limits = _exactly(value, EXECUTOR_KEYS, "the config's executor")
    if any(type(limits[key]) is not int or limits[key] < 0 for key in EXECUTOR_KEYS):
        raise Refused("the executor's limits are whole numbers, 0 or more")
    return {key: int(limits[key]) for key in EXECUTOR_KEYS}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="hamrah-sim-replay")
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--config", type=Path)
    source.add_argument("--tape", type=Path)
    source.add_argument("--list-days", type=Path, help="print the days a bar file holds, as one JSON line, and exit (SIM-3)")
    parser.add_argument("--digits", type=int, default=None, help="--list-days only: the symbol's digits")
    parser.add_argument("--recorder-folder", type=Path, default=None)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--exec-folder", type=Path, default=None, help="the SIM journal's HAMRAH_EXEC_FOLDER (SIM-2)")
    parser.add_argument("--token-file", type=Path, default=None, help="the SIM journal's executor token (SIM-2)")
    parser.add_argument("--broker-offset-minutes", type=int, default=180, help="the tape's only (a config names its own)")
    args = parser.parse_args(argv)
    try:
        if args.list_days is not None:
            return _list_days(args.list_days, args.digits)
        if args.recorder_folder is None:
            raise Refused("--recorder-folder is required to serve")
        return _serve(args)
    except (Refused, OSError, ValueError) as exc:
        print(f"hamrah sim replay refused to start: {exc}", file=sys.stderr, flush=True)
        return 2


def _list_days(path: Path, digits: int | None) -> int:
    """The broker days a bar file holds a bar on, read as the replay reads it to play (SIM-3, D-754): one parser."""
    if digits is None or digits < 0:
        raise Refused("--list-days needs the symbol's --digits")
    bars = read_bar_text(path.read_text(encoding="ascii"), digits)
    days = sorted({time.strftime("%Y-%m-%d", time.gmtime(bar.time)) for bar in bars})
    print(json.dumps({"days": days}), flush=True)
    return 0


STARTS_FILE = "replay-starts.txt"


def _count_start(root: Path, recorder: Path) -> int:
    """How many times a replay started in this SIM root before this one - and one more, written (SIM-3, Book.number_from).

    Kept beside the replay's config, never in the recorder folder: that one is MetaTrader's Common to the journal, and
    holds the recorder's files and nothing else.
    """
    file = root / STARTS_FILE
    if file.exists():
        # A count that cannot be read is refused, never guessed: a guess could hand out an earlier start's tickets.
        try:
            before = int(file.read_text(encoding="ascii").strip())
        except (OSError, ValueError) as exc:
            raise Refused(f"{file} does not hold a count of starts; the simulator will not guess one") from exc
    else:
        # No count yet: a folder that already holds an earlier replay's files (SIM-2's, before the count) was started once.
        before = 1 if recorder.is_dir() and any(path.is_file() for path in recorder.rglob("*")) else 0
    written = root / f"{STARTS_FILE}.tmp"
    written.write_text(str(before + 1), encoding="ascii")
    os.replace(written, file)  # whole or not at all: a crash never leaves half a count
    return before


def _serve(args: argparse.Namespace) -> int:
    problems = refusals(args.port, args.recorder_folder, os.environ, args.exec_folder)
    if problems:
        raise Refused("; ".join(problems))
    market: Market
    if args.config is not None:
        config = json.loads(args.config.read_text(encoding="utf-8"))
        played, series, start, offset_minutes = _bar_day(config)
        limits = _limits(config.get("executor", EA_DEFAULTS))
        slippage = config.get("slippage_points", 0)
        if type(slippage) is not int or slippage < 0:
            raise Refused("slippage_points must be a whole number of points, 0 or more (SIM-F6)")
        login = played.account(start).number
        hide_dates = config.get("hide_dates", False)
        if type(hide_dates) is not bool:
            raise Refused("hide_dates is true or false (SIM-3)")
        exec_folder = None if args.exec_folder is None else ExecFolder(args.exec_folder, login, args.token_file)
        market = SimWorld(played, series, exec_folder, limits, slippage, start, _count_start(args.config.parent, args.recorder_folder))
        always_sample = True
    else:
        market = TapeMarket(args.tape.read_text(encoding="utf-8"))
        start, offset_minutes, always_sample, hide_dates = market.first_time, args.broker_offset_minutes, False, False

    terminal = make_terminal(market)
    sys.modules["MetaTrader5"] = terminal  # step 2: before the connector is imported, anywhere
    from hamrah_journal_connector import mt5_client  # noqa: E402 - the order is the point

    assert_simulated(mt5_client.mt5, terminal)
    from .client import ReplayClient
    from .surface import make_replay_server

    offset_seconds = offset_minutes * 60
    clock = Clock(start, market, lambda: time.time_ns() // 1_000_000, hide_dates)
    account_number = market.account(start).number
    recorder = FakeRecorder(args.recorder_folder, market, account_number, offset_seconds)
    client = ReplayClient(terminal, market, clock, recorder, args.recorder_folder, offset_seconds, always_sample)
    server = make_replay_server(client, clock, market, offset_minutes, args.port)
    client.settle()
    RecorderLoop(client.settle).start()
    print(json.dumps({"listening": server.server_address[1]}), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0
