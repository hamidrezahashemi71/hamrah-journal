# Condition engine fixture — 2026-10-06 with three plans (SIG-A engine, D-860)

The law of `shared/plan-conditions/fixture.test.ts`: on his October M1 export, the journal's condition engine must fire
exactly what `reference_triggers.py` finds — the same rules, bars, minutes and prices. A difference is a defect in the
engine, never a tuning of this file. The bars are the SP2L fixture's own (`shared/sp2l/fixtures/`, pinned there).

| file | what | where it came from | sha256 |
|---|---|---|---|
| `plan_triggers_reference.csv` | the 6 rules that fire on the day's three plans, each with its minute, bar and price | made by `reference_triggers.py` (below) | `b6fa2b1fbda3afe80efc110341ed9ede777a451d78e109d46cf5ec9366fe0194` |

    python -I reference_triggers.py "C:\Forex Trading\sp2l_v2_mini\sp2l_mini_backtest.py" ^
      ..\..\sp2l\fixtures\XAUUSD_M1_202610050105_202610211918.csv plan_triggers_reference.csv

## Why it is an oracle

It shares no code with the journal: pandas builds the M5 bars as `pyramid_run.py` does (`resample("5min")`), and leg 2
runs `sp2l_mini_backtest.py`'s own detector lines — imported `P`, `atr` and `load`, as `reference_hits.py` does — on
the M5 frame. It replays the day as the pass sees it: a look a minute at :05, the quote that minute's open, a position
open from the first look after its open time, a bar counted once it has closed after the plan was written.

## The three plans (the owner's fixture: "a recorded day with three plans → the exact trigger minutes")

| plan | rules | fires |
|---|---|---|
| P1 — BLSH buy, written 11:46 | invalidation: an M5 close below 4151.000 | 12:15 (the 12:10 bar closed at 4150.005) |
| P2 — TREND buy, filled 12:02:30 at 4153.000, stop 4148.000 | M5 close below 4145.000 · 1R 4158.000 · leg 2 on a fresh M5 signal · out by 19:30 Tehran | 1R 13:37 · leg 2 12:25 (the 12:15 signal) · out 19:00 broker · **the invalidation never: it held** |
| P3 — SP2L sell, written 12:22:30 | invalidation: any trade above 4157.000 · out by 17:00 Tehran | 12:27 (the 12:26 bar's 4157.195) · out 16:30 broker |

Times are the broker's clock (FeneFX, UTC+3 in October); his Tehran clock is half an hour ahead.
