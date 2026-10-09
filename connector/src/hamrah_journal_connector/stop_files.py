"""The recorder's event files and the terminal's own log, read and never written (day 23C, D-371).

The only module that opens a file, and the guard's R8 holds it to `open(<path>, "rb")`.
It returns what it read, verbatim. Which line means what (absent, torn, unknown
kind, a modify confirmed or not) is decided in `shared/stops/`, in one place,
because the live assistant will read the same format (D-315).

**Reading never locks out the recorder.** Python's `open` on Windows shares read
and write with other processes. So the EA, which opens its day file with
FILE_SHARE_READ | FILE_SHARE_WRITE, keeps writing while this reads. Excel is what
locked it in check R; this does not.

- Recorder files: `%APPDATA%\\MetaQuotes\\Terminal\\Common\\Files\\HamrahJournal\\
  events-<account>-<brokerYYYYMMDD>.csv`, a fixed path, found with no MetaTrader
  call. ASCII, as the EA writes it (FILE_ANSI). A file that is not ASCII is
  reported as unreadable, never as empty.
- The terminal log: `<terminal data path>\\logs\\<localYYYYMMDD>.log`, UTF-16. Only
  the lines naming the account are returned, and only lines that ended: the last
  line of a log still being written may be cut mid-way.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any, Callable, Mapping

COMMON_FOLDER = ("MetaQuotes", "Terminal", "Common", "Files", "HamrahJournal")
LOG_DATE = r"[0-9]{8}"  # a pattern string, since R4 refuses the name `compile`; `\d` would take any script's digits


def recorder_folder(environ: Mapping[str, str]) -> Path | None:
    """Where the EA writes, or None when this process has no APPDATA to find it by."""
    appdata = environ.get("APPDATA", "")
    return None if appdata == "" else Path(appdata).joinpath(*COMMON_FOLDER)


def recorder_files(folder: Path | None, account: int, read: Callable[[Path], bytes] | None = None) -> dict[str, Any]:
    """Every event file of one account, oldest broker day first. A missing folder is no files."""
    if folder is None or not folder.is_dir():
        return {"files": []}
    name = rf"events-{account}-[0-9]{{8}}\.csv"
    files: list[dict[str, Any]] = []
    for entry in sorted(folder.iterdir(), key=lambda item: item.name):
        if not entry.is_file() or re.fullmatch(name, entry.name) is None:
            continue
        try:
            files.append({"name": entry.name, "text": (read or _read)(entry).decode("ascii")})
        except (OSError, UnicodeDecodeError):  # locked, vanished, or not what the EA writes
            files.append({"name": entry.name, "unreadable": True})
    return {"files": files}


def terminal_log(logs: Path, account: int, date: str, read: Callable[[Path], bytes] | None = None) -> dict[str, Any]:
    """One local day's log, cut to the ended lines that name the account."""
    if re.fullmatch(LOG_DATE, date) is None:
        raise ValueError(f"expected a date as YYYYMMDD, got {date!r}")
    path = logs / f"{date}.log"
    if not path.is_file():
        return {"state": "absent"}
    try:
        data = (read or _read)(path)
        # Today's log may be caught mid-write with half a UTF-16 unit at its end; that piece is unended anyway.
        text = data[: len(data) - len(data) % 2].decode("utf-16")
    except (OSError, UnicodeDecodeError):
        return {"state": "unreadable"}
    marker = f"'{account}': "
    ended = text.split("\n")[:-1]  # the last piece never ended with a newline: written, or being written
    return {"state": "present", "lines": [line.rstrip("\r") for line in ended if marker in line]}


def _read(path: Path) -> bytes:
    """The one read. Each function above takes another `read` for its tests, which may not patch this (R4)."""
    with open(path, "rb") as handle:
        return handle.read()
