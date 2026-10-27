"""The simulated clock T, as an anchor and one formula (HAMRAH_SIM_SPEC.md SIM-K1..K3, SIM-K6).

T is broker-clock seconds: the broker's wall clock written as if it were UTC (SIM-K1). It is never ticked by a
timer. It is computed, on every read, from an **anchor** - where T stood at a real instant, how fast it runs and
whether it runs - and the real clock:

    T(wall) = t                                                   when paused
    T(wall) = t + 60 * floor((wall - wall_ms) * speed / 60000)    when playing

so T advances in whole minutes (SIM-K2), and the journal (`shared/sim/clock.ts`) computes the same T from the same
anchor without asking for it on every read: the two agree without a round trip (SIM-K6). Every control replaces
the anchor; nothing else changes T.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass, replace as with_fields
from typing import Callable, Protocol

MINUTE = 60
DAY = 86_400
SESSION_OPENS = 3_600  # 01:00 broker time, the day's first session minute (SIM-K3)
SPEEDS = (1, 5, 30)


@dataclass(frozen=True)
class Anchor:
    t: int
    wall_ms: int
    speed: int
    playing: bool
    hide_dates: bool


def clock_at(anchor: Anchor, wall_ms: int) -> int:
    """T at a real instant, by the anchor. The journal's twin is `clockAt` in shared/sim/clock.ts."""
    if not anchor.playing:
        return anchor.t
    elapsed = max(0, wall_ms - anchor.wall_ms)
    return anchor.t + MINUTE * ((elapsed * anchor.speed) // 60_000)


class Bars(Protocol):
    def next_bar_after(self, t: int) -> int | None: ...

    def first_bar_from(self, t: int) -> int | None: ...


def day_start(t: int) -> int:
    return t - t % DAY


class Clock:
    """The controls of SIM-K3 over one anchor. Thread-safe: the HTTP server is threaded."""

    def __init__(self, start: int, bars: Bars, wall_ms: Callable[[], int], hide_dates: bool = False) -> None:
        self._bars = bars
        self._wall_ms = wall_ms
        self._lock = threading.Lock()
        self._anchor = Anchor(t=start, wall_ms=wall_ms(), speed=1, playing=False, hide_dates=hide_dates)

    def now(self) -> int:
        with self._lock:
            return clock_at(self._anchor, self._wall_ms())

    def anchor(self) -> Anchor:
        with self._lock:
            return self._anchor

    def _move(self, change: Callable[[Anchor, int], Anchor]) -> Anchor:
        with self._lock:
            wall = self._wall_ms()
            here = with_fields(self._anchor, t=clock_at(self._anchor, wall), wall_ms=wall)
            self._anchor = change(here, wall)
            return self._anchor

    def play(self) -> Anchor:
        return self._move(lambda here, _: with_fields(here, playing=True))

    def pause(self) -> Anchor:
        return self._move(lambda here, _: with_fields(here, playing=False))

    def set_speed(self, speed: int) -> Anchor:
        if speed not in SPEEDS:
            raise ValueError(f"speed must be one of {SPEEDS}, got {speed!r}")
        return self._move(lambda here, _: with_fields(here, speed=speed))

    def step(self) -> Anchor:
        """T = the next bar the file holds after T: one M1 bar, across any gap (SIM-K2). At the file's end, T stays."""
        return self._move(lambda here, _: with_fields(here, t=self._bars.next_bar_after(here.t) or here.t))

    def next_day(self) -> Anchor:
        """T = the first bar at or after 01:00 of the next day the file holds bars on (SIM-K3); weekends are passed."""
        def jump(here: Anchor, _: int) -> Anchor:
            first = self._bars.first_bar_from(day_start(here.t) + DAY)
            if first is None:
                return here
            opened = self._bars.first_bar_from(day_start(first) + SESSION_OPENS)
            return with_fields(here, t=opened if opened is not None else first)
        return self._move(jump)

    def seek(self, t: int) -> Anchor:
        """T = `t`, any second (SIM-K3): a recording's answers are at arbitrary seconds."""
        if t <= 0:
            raise ValueError(f"a clock is a positive broker second, got {t!r}")
        return self._move(lambda here, _: with_fields(here, t=t))

    def hide_dates(self, on: bool) -> Anchor:
        return self._move(lambda here, _: with_fields(here, hide_dates=on))
