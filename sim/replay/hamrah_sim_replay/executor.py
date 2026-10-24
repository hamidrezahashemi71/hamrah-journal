"""The simulator's exec folder, as HamrahExecutor reads and writes it (SIM-2, SIM-R4, D-744).

The files of `shared/executor/protocol.ts` in `<SIM recorder folder>\\exec\\` - the SIM journal's `HAMRAH_EXEC_FOLDER`,
never MetaTrader's Common folder (`guard.py` refuses that folder for the recorder, and this is inside it):

- **Requests** `req-<login>-<id>.txt`, taken once each: a file without `end=1` is not a file yet and is read again
  later; any other is taken, whatever it says, and answered. Its age is the file's **real** age: the EA measures
  `created_broker` against the broker's clock, but the simulated clock runs 30 minutes a real minute and moves in
  whole minutes, so on it every request would be STALE (D-744).
- **Answers** `ack-<login>-<id>-<n>.txt`, n = 1, 2, ... per id, written to a temporary name and moved into place, never
  over an existing one.
- **The heartbeat** `heartbeat-<login>.txt` every 10 real seconds, `mode=SIM`.
- **KILL** - the file his EA obeys: while it is there every request is refused DISABLED and the heartbeat says
  `enabled=0` (the world removes the pending orders).
- **A restart** keeps the folder: an id with an answer is taken already, and an order last answered PLACED is
  answered REMOVED - the simulated terminal it was in has gone with the old process (D-746).
"""

from __future__ import annotations

import json
import os
import re
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from .ea_files import Ack, format_ack, format_heartbeat
from .ea_rules import ABSENT, BAD, Request, broker_seconds, parse_request

HEARTBEAT_SECONDS = 10


@dataclass(frozen=True)
class Taken:
    id: str
    request: Request | None  # None: BAD_FILE
    age_seconds: int

    @property
    def created(self) -> int:
        return broker_seconds(self.request.created_broker) if self.request is not None else 0


class ExecFolder:
    def __init__(self, folder: Path, login: int, token_file: Path | None, wall: Callable[[], float] = time.time) -> None:
        self.folder = folder
        self.login = login
        self._token_file = token_file
        self._wall = wall
        self._taken: set[str] = set()
        self._last_n: dict[str, int] = {}
        self._beat_at = 0.0
        self._request = rf"req-{login}-([0-9a-z]{{8}})\.txt"
        self._ack = rf"ack-{login}-([0-9a-z]{{8}})-([1-9][0-9]{{0,5}})\.txt"

    def token(self) -> str:
        """The SIM journal's own executor token (`secrets/executor.json`), read on each use - set after the replay starts."""
        if self._token_file is None:
            return ""
        try:
            token = json.loads(self._token_file.read_text(encoding="utf-8")).get("token", "")
        except (OSError, ValueError, AttributeError):
            return ""
        return token if isinstance(token, str) else ""

    def killed(self) -> bool:
        return (self.folder / "KILL").exists()

    def recover(self) -> list[str]:
        """Every id already answered is taken; the ids whose last answer is PLACED - orders of a terminal that is gone."""
        self.folder.mkdir(parents=True, exist_ok=True)
        last: dict[str, tuple[int, str]] = {}
        for entry in self.folder.iterdir():
            match = re.fullmatch(self._ack, entry.name)
            if match is None:
                continue
            request_id, n = match.group(1), int(match.group(2))
            self._taken.add(request_id)
            self._last_n[request_id] = max(self._last_n.get(request_id, 0), n)
            if n >= last.get(request_id, (0, ""))[0]:
                status = re.search(r"^status=([A-Z_]+)$", entry.read_text(encoding="ascii", errors="replace"), re.MULTILINE)
                last[request_id] = (n, status.group(1) if status else "")
        return sorted(request_id for request_id, (_, status) in last.items() if status == "PLACED")

    def new_requests(self) -> list[Taken]:
        """The requests not taken yet, a bad file first, then in `created_broker` order (D-704)."""
        if not self.folder.is_dir():
            return []
        taken: list[Taken] = []
        now = self._wall()
        for entry in self.folder.iterdir():
            match = re.fullmatch(self._request, entry.name)
            if match is None or match.group(1) in self._taken:
                continue
            try:
                text = entry.read_bytes().decode("ascii")
                age = int(now - entry.stat().st_mtime)
            except (OSError, UnicodeDecodeError):
                text, age = "", 0
            read = parse_request(text) if text else BAD
            if read == ABSENT:
                continue  # still being written: read again on the next pass
            self._taken.add(match.group(1))
            ok = isinstance(read, Request) and read.id == match.group(1) and _real_dates(read)
            taken.append(Taken(match.group(1), read if ok and isinstance(read, Request) else None, max(age, 0)))
        return sorted(taken, key=lambda one: (one.request is not None, one.created, one.id))

    def answer(self, ack: Ack) -> None:
        n = self._last_n.get(ack.id, 0) + 1
        while (self.folder / f"ack-{self.login}-{ack.id}-{n}.txt").exists():
            n += 1
        self._last_n[ack.id] = n
        _write_new(self.folder / f"ack-{self.login}-{ack.id}-{n}.txt", format_ack(ack))

    def beat(self, now: int, enabled: bool, force: bool = False) -> None:
        wall = self._wall()
        if not force and wall - self._beat_at < HEARTBEAT_SECONDS:
            return
        self._beat_at = wall
        self.folder.mkdir(parents=True, exist_ok=True)
        path = self.folder / f"heartbeat-{self.login}.txt"
        temporary = path.with_name(f".tmp-{path.name}")
        temporary.write_bytes(format_heartbeat(self.login, enabled, now).encode("ascii"))
        os.replace(temporary, path)


def _real_dates(request: Request) -> bool:
    """Its broker times are days that exist: `2026-02-30T00:00:00` has the shape and is no instant - a BAD_FILE, never
    an exception that would lose the batch it came in (data-integrity-reviewer, SIM-2a)."""
    try:
        broker_seconds(request.created_broker)
        if request.op == "PLACE":
            broker_seconds(request.expires_broker)
    except ValueError:
        return False
    return True


def _write_new(path: Path, text: str) -> None:
    temporary = path.with_name(f".tmp-{path.name}")
    temporary.write_bytes(text.encode("ascii"))
    os.replace(temporary, path)
