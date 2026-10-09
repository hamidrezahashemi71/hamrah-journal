# Hamrah Recorder (EA)

The recorder writes your stop/target changes and closing deals to a file, so the journal can later show
**"stop when set"**, **"seen at startup"** and **"stop at close"** (HAMRAH_DAY_SYNC_SPEC Addendum A).
It **watches only**: `shared/recorder-guard.ts` refuses every name that could trade, and `pnpm verify` runs it.

Day 23A shipped the source. **Since 23C-1 the connector reads its files** (`GET /recorder-events`), and
`shared/stops/` decides what each line means. The `#trade` card shows the stops from 23C-2, which adds the columns
and the sync's rows. A session still never touches the terminal or the EA.

## Install (once — you do this; a session never touches the terminal)

1. Copy `HamrahRecorder.mq5` to
   `%APPDATA%\MetaQuotes\Terminal\D0E8209F77C8CF37AD8BF550E51FF075\MQL5\Experts\HamrahJournal\`.
2. Open it in MetaEditor and press **Compile**. Expect **0 errors, 0 warnings**.
3. In MetaTrader, drag **HamrahRecorder** onto one chart (any symbol). In its properties, on the
   **Common** tab, leave **Allow Algo Trading unticked**. Leave the toolbar's **Algo Trading** button off.
4. The Experts tab prints
   `HamrahRecorder: started. Algo trading allowed for this EA = false …`.

Its files are in `%APPDATA%\MetaQuotes\Terminal\Common\Files\HamrahJournal\`,
one per login and broker day: `events-53196379-20261008.csv`.

## Measure before relying on it

- **V1 — events arrive with algo trading off.** With both switches off, open a small trade on the
  demo, then set its stop on the chart. Expected: a `v1,POSITION,…` line with your stop in today's
  file within a second. Close the trade: a `v1,EXIT,…` line. **If no line appears, the recorder design
  is wrong; report it and nothing is built on it.**
- **V2 — a stop set from the phone.** With the desktop terminal online, move that stop from the MT5
  phone app. Expected: one more `v1,POSITION,…` line. If none appears, say so. The journal will then
  label a phone-set stop as missing rather than show a later one as "when set".
- **Restart, and the backfill.** Remove the EA from the chart. Open and close **two** small trades
  while it is off, then attach it again. Expected:
  - one `EXIT` line for **each** of the two closes;
  - `STARTUP` lines for any positions still open;
  - no `EXIT` line twice.

  The two closes test the backfill fix of 23A-1: the first version would have recorded only one of
  them, and no test in the repository can run MQL5 to catch that.

Report V1, V2 and the restart as **pass** or **fail**, and paste the lines.

**Measured on 53196379, 2026-10-08: V1, V2 and the restart PASS** (lines in HAMRAH_DAY_SYNC_SPEC Addendum A).
The first re-attach of the restart check lost both lines, with `error 5004` while the file was open in Notepad.
Day 23A-2 fixed that (D-320), and the check below proves the fix.

- **R — a write that fails is kept, then written once (23A-2's fix).** Compile the new version: copy it over
  the old one, then press **Compile** and expect 0 errors and 0 warnings. Replace the EA on the chart with it,
  then:
  1. Open today's `events-…csv` in **Excel**, which locks the file. Notepad may not lock it.
  2. Open a small demo trade and set its stop on the chart. This is a **live** event. Expected in the Experts
     tab: `HamrahRecorder: 1 lines waiting for events-…csv (error 5004); the next attempt is in 5 s.`, then a
     line like it every 5 s.
  3. Close the trade. Expected: the count grows to 2.
  4. Close Excel, which releases the file. Expected within 5 s: `every waiting line is written`. The file
     then has the `POSITION` line and the `EXIT` line, **each once**.
  5. Remove the EA and attach it again. That runs the backfill. Expected: **no** second `EXIT` line for
     that trade.

  If a line is missing or appears twice, report it with the Experts tab. 23C relies on the recorder only once R passes.

  **R — PASS, measured on 53196379, 2026-10-08.** Today's file was held open in Excel through a stop-set and a close.
  Both lines were written exactly once after Excel closed:
  ```
  v1,POSITION,1791463627000,53196379,386812340,0,XAUUSD,4116.05,0.00
  v1,EXIT,1791463655020,53196379,386812340,342994587,XAUUSD,4116.05,0.00
  ```
  The Experts tab printed `1 lines waiting … (error 5004); the next attempt is in 5 s` five times, then
  `2 lines waiting` four times, then `every waiting line is written (2 in this attempt)`.
  **The recorder is cleared for 23C.**

  **Known, and accepted (D-320).** If the EA is removed, or the chart's symbol or timeframe changes, while lines
  are still waiting, those lines are printed whole in the Experts tab (`HamrahRecorder: unwritten …`), not kept.
  An `EXIT` or `STARTUP` line comes back with the next backfill. A stop move (`POSITION`) does not, so copy it
  from the Experts tab if it matters.

## File format (v1)

The format is designed to be reused by the live assistant.

```
#hamrah-events v1
v1,<KIND>,<broker_time_msc>,<login>,<position>,<deal>,<symbol>,<sl>,<tp>
```

| kind | meaning | label in the journal |
|---|---|---|
| `POSITION` | the position's sl/tp as it now stands, live | the first non-zero sl is "stop when set" |
| `EXIT` | `DEAL_SL`/`DEAL_TP` of a closing deal | "stop at close — may differ from the stop when set" |
| `STARTUP` | an open position's sl/tp when the EA started | "seen at startup", never "when set" |

- `DEAL`, `ACCOUNT`, `SHOT` and `NEWS` are reserved for the live assistant.
- A reader ignores a kind it does not know. The journal's reader is `shared/stops/recorder-file.ts`.
- The first `POSITION` or `STARTUP` line marks when the recorder started running. Positions opened before it may
  take "stop when set" from the terminal's own log (D-320). Backfilled `EXIT` lines carry historical times, so they
  never mark it.
- A line with no end-of-line, or with the wrong number of fields, is **absent**, never zero.
- Times are on the broker's clock. A position change carries whole seconds, so its last three digits are `000`.
