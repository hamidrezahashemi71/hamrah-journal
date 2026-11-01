"""The real connector's MetaTrader client, reading the simulated terminal at the clock (D-728).

Imported only after `main.py` has installed the simulated terminal as `MetaTrader5`, so the `mt5` this module's
base class calls is that terminal - `main.py` checks it before it serves anything.

`Mt5Client` is used as it is. This subclass only:

- **pins one instant per answer**: every request reads the clock once, pins it on the terminal, brings the
  simulated account and the fake recorder's files to it, and only then lets the real code read - so no answer mixes two instants, and none is
  served from later than the clock it was asked at (SIM-L);
- gives the terminal-process check, the sleep and the host clock the simulated ones: the terminal is always
  "running", a sleep passes no simulated time, and the host instant is T less the broker's offset;
- reads the recorder's files from the SIM folder with the connector's own reader of them, not from `%APPDATA%`;
- answers `/terminal-log` as absent, always (SIM-C11);
- on a bar-file day, gives every `/deals` answer the clock samples of the played symbol (SIM-C14, D-732): the real
  connector samples only the symbols of the deals it returns, so an account with no trade yet would never have
  its clock measured, and the journal - which never guesses one - would judge nothing all day.
"""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any, Callable

from hamrah_journal_connector.deals import normalize_clock
from hamrah_journal_connector.mt5_client import Mt5Client
from hamrah_journal_connector.stop_files import recorder_files

from .clock import Clock
from .market import Market
from .recorder import FakeRecorder


class ReplayClient(Mt5Client):
    def __init__(
        self,
        terminal: Any,
        market: Market,
        clock: Clock,
        recorder: FakeRecorder,
        recorder_folder: Path,
        offset_seconds: int,
        always_sample: bool,
    ) -> None:
        self._pin = terminal.pin
        self._market = market
        self._clock = clock
        self._recorder = recorder
        self._folder = recorder_folder
        self._offset = offset_seconds
        self._always_sample = always_sample
        self._outer = threading.Lock()
        super().__init__(
            is_terminal_running=lambda: True,
            sleep=lambda seconds: None,
            host_unix_ms=lambda: (self._pin.now() - offset_seconds) * 1000,
        )

    def _at(self, read: Callable[[int], dict[str, Any]]) -> dict[str, Any]:
        with self._outer:
            t = self._clock.now()
            self._pin.t = t
            try:
                self._market.advance(t)  # the account's orders, fills and answers up to T (SIM-2), before anything reads
                self._recorder.sync(t)
                return read(t)
            finally:
                self._pin.t = None

    def snapshot(self) -> dict[str, Any]:
        return self._at(lambda t: Mt5Client.snapshot(self))

    def specification(self, symbol: str) -> dict[str, Any]:
        return self._at(lambda t: Mt5Client.specification(self, symbol))

    def quote(self, symbol: str) -> dict[str, Any]:
        return self._at(lambda t: Mt5Client.quote(self, symbol))

    def live(self) -> dict[str, Any]:
        return self._at(lambda t: Mt5Client.live(self))

    def bars(self, symbol: str, unix_from: int, unix_to: int, ohlc: bool = False) -> dict[str, Any]:
        # `ohlc` passed on as the journal asked (SIG-A, D-852): the condition engine reads replayed bars too (D-860).
        return self._at(lambda t: Mt5Client.bars(self, symbol, unix_from, unix_to, ohlc))

    def deals(self, unix_from: int, unix_to: int, clock_symbol: str | None = None) -> dict[str, Any]:
        # The journal's named symbol (WRAP-3-LIVE item 4, D-764) goes to the real code as it is - sampled there only
        # when no deal gives one, exactly as on his terminal; SIM-C14 still adds the played symbol on a bar-file day.
        def read(t: int) -> dict[str, Any]:
            answer = Mt5Client.deals(self, unix_from, unix_to, clock_symbol)
            if self._always_sample:
                answer["clock"] = self._sampled(answer["clock"], t)
            return answer
        return self._at(read)

    def recorder_events(self, account: int) -> dict[str, Any]:
        return self._at(lambda t: recorder_files(self._folder, account))

    def terminal_log(self, account: int, date: str) -> dict[str, Any]:
        return {"state": "absent"}

    def trade(self, request: Any) -> dict[str, Any]:
        """The manual trade (SIM-2b), at the instant the request is answered - the book brought to it first."""
        return self._at(lambda t: self._market.trade(t, request))

    def player_state(self) -> dict[str, Any]:
        """The mechanical player's book at T (SIM-4): its start, its cursor, its first ticket and its login."""
        return self._at(lambda t: self._market.player_state(t))

    def player_op(self, request: Any) -> dict[str, Any]:
        """A step or a place on the player's book (SIM-P2, SIM-P5), at the instant it is answered."""
        return self._at(lambda t: self._market.player_op(t, request))

    def player_deals(self, unix_from: int, unix_to: int) -> dict[str, Any]:
        """The player's deals, by the connector's own `deals` over the player's book (SIM-P1) - in `/deals`' shape, with
        SIM-C14's clock samples, so the journal's own sync reads them as it reads his."""
        def read(t: int) -> dict[str, Any]:
            refused = self._market.player_state(t)
            if "error" in refused:
                return refused
            with self._market.reading_player():
                answer = Mt5Client.deals(self, unix_from, unix_to, None)
            if self._always_sample:
                answer["clock"] = self._sampled(answer["clock"], t)
            return answer
        return self._at(read)

    def settle(self) -> None:
        """Brings the fake recorder's files to the clock now, after a control moved it, before the control answers."""
        self._at(lambda t: {})

    def _sampled(self, clock: dict[str, Any], t: int) -> dict[str, Any]:
        """SIM-C14: one sample per symbol - the deals' own and the played one - read one second before T, and the
        first re-read at T. On a live bar the quote has moved on by then, as a live market's has; between bars it
        has not, and the journal's clock check refuses it exactly as it refuses a shut market's."""
        symbols = sorted({str(sample["symbol"]) for sample in clock["samples"]} | {self._market.played_symbol})
        samples: list[dict[str, Any]] = []
        recheck: dict[str, Any] | None = None
        for symbol in symbols:
            quote = self._market.quote(symbol, t)
            if quote is None:
                continue
            moved = 1 if self._market.is_live(symbol, t) else 0
            samples.append({"symbol": symbol, "quote_time": quote.quote_time - moved, "host_unix_ms": (t - 1 - self._offset) * 1000})
            if recheck is None:
                recheck = {"symbol": symbol, "quote_time": quote.quote_time, "host_unix_ms": (t - self._offset) * 1000}
        return normalize_clock(samples, recheck)
