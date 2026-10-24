"""What the replay refuses to start with (SIM-D5, SIM-D6, D-728).

Checked before anything is served, each with a plain sentence naming what it would have reached:

- port 18813, the real connector's (SIM-D5);
- a recorder folder or an executor folder under `%APPDATA%\\MetaQuotes\\Terminal\\Common` - the fake recorder
  would write into the folder his real recorder reads, the EA's double answer requests his real executor reads
  (SIM-D6, SIM-2);
- a connector whose `MetaTrader5` is not the simulated terminal - the real package is installed on his machine, and
  a replay that imported it would attach to his real, logged-in terminal (D-728).
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any, Mapping

REAL_CONNECTOR_PORT = 18813
COMMON = ("MetaQuotes", "Terminal", "Common")


class Refused(RuntimeError):
    """The replay will not start; the message says why, in a sentence."""


def _parts(path: Path) -> tuple[str, ...]:
    return tuple(part.casefold() for part in Path(os.path.realpath(path)).parts)


def is_within(path: Path, root: Path) -> bool:
    """Case-blind and through junctions, as Windows resolves a path: the same rule as `within()` in e2e-root.ts."""
    inner, outer = _parts(path), _parts(root)
    return inner[: len(outer)] == outer


def refusals(port: int, recorder_folder: Path, environ: Mapping[str, str], exec_folder: Path | None = None) -> list[str]:
    found: list[str] = []
    if port == REAL_CONNECTOR_PORT:
        found.append(f"port {REAL_CONNECTOR_PORT} is the real MetaTrader connector's; the replay takes its own (SIM-D5)")
    appdata = environ.get("APPDATA", "")
    for what, folder in (("recorder folder", recorder_folder), ("executor folder", exec_folder)):
        if folder is not None and appdata != "" and is_within(folder, Path(appdata).joinpath(*COMMON)):
            found.append(
                f"the {what} {folder} is inside MetaTrader's Common folder, where the real recorder and"
                " executor read; the replay writes only under its own SIM folder (SIM-D6)"
            )
    return found


def assert_simulated(connector_terminal: Any, simulated: Any) -> None:
    if connector_terminal is not simulated:
        raise Refused(
            "the connector loaded a MetaTrader5 that is not the simulated terminal - it could attach to the real,"
            " logged-in terminal - so the replay will not start (D-728)"
        )
