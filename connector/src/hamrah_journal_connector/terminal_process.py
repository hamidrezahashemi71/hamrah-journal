"""Is a MetaTrader 5 terminal already running?

Asked before every initialize(), because initialize() with no arguments STARTS
a terminal when none is running, and opening a page in the journal must never
start a trading terminal (owner's ruling, day 16; D-239).

The only file the read-only guard lets use a subprocess. What it runs is
Windows' own read-only process list, with fixed arguments.
"""

from __future__ import annotations

import subprocess

TERMINAL_IMAGE = "terminal64.exe"


class ProcessCheckFailed(RuntimeError):
    """The process list could not be read. Not the same as "no terminal": it
    is reported as a fault, never as absence (day 16: a connector whose parent
    console had gone reported an open terminal as closed)."""


def listed(tasklist_output: str) -> bool:
    """Whether tasklist's filtered output names the terminal (pure, tested)."""
    return any(
        line.strip().lower().startswith(TERMINAL_IMAGE)
        for line in tasklist_output.splitlines()
    )


def terminal_running() -> bool:
    try:
        result = subprocess.run(
            ["tasklist", "/FI", f"IMAGENAME eq {TERMINAL_IMAGE}", "/NH"],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
            stdin=subprocess.DEVNULL,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise ProcessCheckFailed(f"the process list could not be read: {exc!r}") from exc
    if result.returncode != 0:
        raise ProcessCheckFailed(f"tasklist exited {result.returncode}: {result.stderr.strip()!r}")
    return listed(result.stdout)
