# Hamrah Recorder (EA)

The recorder writes your stop/target changes and closing deals to a file, so the journal can later show
**"stop when set"**, **"seen at startup"** and **"stop at close"** (HAMRAH_DAY_SYNC_SPEC Addendum A).
It **watches only**: `shared/recorder-guard.ts` refuses every name that could trade, and `pnpm verify` runs it.

Day 23A ships the source only. **Nothing in the journal reads its files until 23C**, and 23C is built
only if V1 and V2 below pass.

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
- A reader ignores a kind it does not know.
- A line with no end-of-line, or with the wrong number of fields, is **absent**, never zero.
- Times are on the broker's clock. A position change carries whole seconds, so its last three digits are `000`.
