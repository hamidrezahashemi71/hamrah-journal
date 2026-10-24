"""The fake recorder: HamrahRecorder.mq5's files, written from the simulated state at T (SIM-R1..R5, D-731).

The journal's readers are not changed for SIM; they read these files exactly as they read the EA's, from the SIM
instance's own folder - never the real Common folder (SIM-D6, refused at start by `guard.py`). What is written is
**the set the recorder would hold at T, and nothing later**: on every sync each managed file is made to hold that
state, and a managed file the state at T does not hold is removed (the clock may have been sent back).

- `events-<login>-<YYYYMMDD>.csv` (SIM-R1): the market's own event files - a recording's, verbatim; none on a
  bar-file day until SIM-2 opens positions.
- `notify-reader-<login>.csv` (SIM-R3): `v1,<GMT unix>`, the EA's 5-second heartbeat, at the simulated GMT, so the
  journal sees a recorder that answers (`readerState`, `stopsGivenHeartbeat`).
- `calendar-<login>.csv` (SIM-R2) is **not written in SIM-1**: there is no calendar of historical days to replay,
  and a calendar of no events would say the day was quiet. Absent is the truth (D-731).

Bytes as the EA writes them: ASCII, CRLF, no BOM. Each file is written whole to a temporary name and moved into
place, so a reader never sees half of one.
"""

from __future__ import annotations

import os
import re
import threading
import time
from pathlib import Path
from typing import Callable

from .market import Market

EVENTS = r"events-([0-9]+)-[0-9]{8}\.csv"  # a pattern string: R4 refuses the name of re's pattern builder
EOL = "\r\n"


def heartbeat(gmt_unix: int) -> str:
    return f"v1,{gmt_unix}{EOL}"


class FakeRecorder:
    def __init__(self, folder: Path, market: Market, account_number: int, offset_seconds: int) -> None:
        self._folder = folder
        self._market = market
        self._number = account_number
        self._offset = offset_seconds
        self._written: dict[str, str] = {}
        self._names: set[str] | None = None
        self._lock = threading.Lock()

    def _managed(self, name: str) -> bool:
        events = re.fullmatch(EVENTS, name)
        return name == f"notify-reader-{self._number}.csv" or (events is not None and int(events.group(1)) == self._number)

    def wanted(self, t: int) -> dict[str, str]:
        files = dict(self._market.recorder_files(t))
        files[f"notify-reader-{self._number}.csv"] = heartbeat(t - self._offset)
        return files

    def sync(self, t: int) -> None:
        """The folder made to hold `wanted(t)`. It is the replay's own, so what was written is known: the folder is
        listed only when the set of files changes (and on the first sync), and a file is written only when its
        text does."""
        with self._lock:
            wanted = self.wanted(t)
            if self._names != set(wanted):
                self._folder.mkdir(parents=True, exist_ok=True)
                for entry in self._folder.iterdir():
                    if entry.is_file() and self._managed(entry.name) and entry.name not in wanted:
                        entry.unlink()
                        self._written.pop(entry.name, None)
                self._names = set(wanted)
            for name, text in wanted.items():
                if self._written.get(name) != text:
                    _write_whole(self._folder / name, text.encode("ascii"))
                    self._written[name] = text


def _write_whole(path: Path, data: bytes) -> None:
    temporary = path.with_name(f".{path.name}.tmp")
    temporary.write_bytes(data)
    for attempt in range(20):
        try:
            os.replace(temporary, path)
            return
        except PermissionError:  # a reader holds the file open without sharing delete; it lets go within milliseconds
            if attempt == 19:
                raise
            time.sleep(0.01)


class RecorderLoop:
    """Keeps the files - and since SIM-2 the account (`world.py`) - at T while the clock plays, between requests: the
    journal reads the folder itself, and an order must fill on its bar whether or not anything asks. `tick` is the
    client's `settle`, so a pass takes the same lock and the same instant as an answer."""

    def __init__(self, tick: Callable[[], None], period_seconds: float = 0.25) -> None:
        self._tick = tick
        self._period = period_seconds
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, name="fake-recorder", daemon=True)

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def _run(self) -> None:
        while not self._stop.wait(self._period):
            try:
                self._tick()
            except OSError as exc:  # said, not swallowed: a recorder that stops writing is a recorder the journal sees go silent
                print(f"fake recorder: {exc}", flush=True)
