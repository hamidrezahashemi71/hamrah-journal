# Hamrah Prep (indicator)

`HamrahPrep` does stage 1 of your pre-market routine (`playbook\MARKET_PREP.md` §1) by itself: at the close of the
09:25 M5 bar it reads the 01:00–09:30 window, yesterday's high and low, and the M1 bars of the previous trading day and
of today up to 09:30 (Friday's on a Monday), and

- draws six lines on the chart — **PDH, PDL, OR-H, OR-L** (solid, with `xN` touches) and **RN** above and below, plus
  **MM** on a trend day (dotted) — and a two-line label in the top-right corner;
- sounds the terminal's **Alert** when the price comes within 1 × ATR5 of PDH, PDL, OR-H or OR-L — once per level and
  side a day, again only after the price has left by 2 × that distance. An `Alert` is the terminal's popup and sound
  only: it sends **no phone push** (that would need `SendNotification`, which the guard refuses until you rule on it);
- writes **one file** for the journal: `Common\Files\HamrahJournal\prep\<login>_<SYMBOL>_<YYYYMMDD>.csv`. The journal
  reads it within five seconds and writes the card «پرپ خودکار 09:30»;
- **reads three files the journal writes** — `prep\plans_<login>_<SYMBOL>.csv`, `prep\levels_<login>_<SYMBOL>.csv` and
  `prep\settings_<login>.csv` — every second (1.03), and draws the open #plans you marked «نمایش روی چارت» (entry
  yellow, stop red, target green; the order's cancel level and the plan's invalidation dotted — «Plan lines» below), your
  levels from «سطوح» («Your levels»), and today's high and low when you switch them on;
- **writes its status** — `prep\status_<login>_<SYMBOL>_<TF>.txt` — every five seconds and after a redraw, and «stopped»
  when you remove it: the journal's «اندیکاتور» tab reads it to say which version runs on which chart and what it drew.

It is an **indicator, not an EA**: it places, changes and removes nothing, and sends nothing anywhere.
`shared/indicator-guard.ts` reads its source in every `pnpm verify` and fails on any name that could do more. The
recorder and the executor are untouched. It computes **once a day**, from closed bars only: before 09:30 the corner says
`PREP: waiting for 09:30 close`; at your broker day's end everything is cleared and it waits for the next day.

## Install (once — you do this; a session never touches the terminal)

1. Copy seven files into each terminal's data folder (MetaEditor → File → Open Data Folder → `MQL5\`):
   - `HamrahPrep.mqh`, `HamrahPlanLines.mqh`, `HamrahChartFiles.mqh`, `HamrahChartDraw.mqh` and `tests\PrepFixtures.mqh` →
     `MQL5\Include\HamrahJournal\`
   - `HamrahPrep.mq5` → `MQL5\Indicators\HamrahJournal\`
   - `tests\PrepSelfTest.mq5` → `MQL5\Scripts\HamrahJournal\`
2. Open `HamrahPrep.mq5` in MetaEditor and press **Compile**; then `PrepSelfTest.mq5`. Expect **0 errors** for each.
   **If either does not compile, stop and paste the errors** — no session can compile MQL5, so this is the first time
   this code meets the compiler.
3. Run the self-test (below) before attaching.
4. Open an XAUUSD chart (any timeframe; M5 is easiest to read). Drag **HamrahPrep** (Navigator → Indicators →
   HamrahJournal) onto it. **Algo Trading stays off** — an indicator needs none. On the **Inputs** tab set
   **BrokerDayEnd** to the account's broker day end (Settings → «حساب» → the rollover minute; 23:55 on FeneFX).
5. Before 09:30 the corner reads `PREP: waiting for 09:30 close`. After it: the lines, the label
   `RANGE | move … | ratio 0.43 | 8.01 ATR` / `ATR5 4.27 | ATR1 1.62 | frozen 09:30`, and in the Experts tab
   `HamrahPrep: <login>_XAUUSD_<date>.csv written - RANGE, 102 M5 bars.` The card appears in the journal within seconds.
   Attached after 09:30, it computes at once. Re-attaching writes the same bytes again; the journal keeps the first.

Do the same on the Alpari and the FeneFX terminal: each writes its own file (its login is in the name), and the journal
takes each into the account with that login.

## Inputs

| Input | Default | What it does |
|---|---|---|
| `OrStart` / `OrEnd` | 01:00 / 09:30 | The window, broker clock; 01:00 inside, 09:30 not. |
| `RatioMin` · `AtrMult` · `AtrPeriod` | 0.60 · 3.0 · 14 | Trend when \|move\| ≥ 0.6 × range **and** ≥ 3 × ATR(14, M5) — SIG-A's rule, the same integers. ATR is the mean of 14 true ranges (MT5's own ATR), not Wilder's (D-937). |
| `BrokerDayEnd` | 23:55 | The account's day end: the 23:55 bar belongs to the next day. `00:00` = midnight. PDH/PDL are the previous trading day by it (Monday → Friday). |
| `RoundStep` | 50 | The RN grid, in price units. Display only. |
| `TouchTolAtr1` · `TouchLookbackDays` | 1.0 · 1 | A touch: an M1 bar within 1 × ATR(14, M1) of the level that does not close beyond it; touches 5+ bars apart are separate. Counted over the previous trading day — whole, by `BrokerDayEnd`; Friday on a Monday — and today up to 09:30; `2` adds the day before it. Weekend bars belong to no day (D-982, replacing 48 clock hours, which on a Monday began on Saturday). |
| `AlertNearLevel` · `AlertDistanceAtr5` | true · 1.0 | The Alert, and its distance in × ATR(14, M5). |
| `WriteCsv` | true | Write the journal's file. |
| `ColorTradable` · `ColorMagnet` · `ObjPrefix` | grey-blue · grey · `HP_` | Looks; every object it draws starts `HP_`. **1.03 refuses a prefix shorter than two characters** — an empty one would have it delete every object on the chart, yours too. |
| `ShowPlans` | true | Draw the journal's marked plans. `false`: no plan lines. |
| `ShowLevels` · `LevelText` | true · `typed` | Draw your levels; their text your words (`typed`) or the price alone (`price`) — if MetaTrader cannot join your Farsi, choose `price`. |
| `ShowDayHighLow` | false | Today's high and low, live (`HP_DAY_H`, `HP_DAY_L`). |
| `ShowPrepPdhPdl` · `ShowPrepOr` · `ShowPrepRn` · `ShowPrepMm` · `ShowCorner` | true | Each group of the 09:30 lines, and the corner label, on or off. Display only: the 09:30 file is written as ever. |
| `PlanCancelColor` · `PlanInvalColor` | crimson · medium purple | The plan's cancel level (C) and invalidation (I), dotted. |
| `LevelColor` · `LevelResColor` · `LevelSupColor` · `LevelZoneColor` · `LevelNoteColor` · `LevelBandColor` · `DayHlColor` | white smoke · hot pink · deep sky blue · silver · grey · `#27273b` · aqua | Colour by meaning (your ruling, Q2 = A). |

**Every switch and colour above from `ShowPlans` on, and the alert's two, can also be set from the journal** — «پنل پلن‌ها» →
«اندیکاتور» writes `prep\settings_<login>.csv`, which overrides the input while it holds a value; «برگشت به ورودی‌های
اندیکاتور» clears them. `OrStart`, `OrEnd`, `BrokerDayEnd` and the other computation inputs never come from the journal:
they shape the 09:30 file it imports.
| `PlanEntryColor` · `PlanStopColor` · `PlanTargetColor` | gold · red · lime | Your convention: entry yellow, stop red, target green. |

`LabelLang` (Farsi chart labels) is not here yet: your answer is pending, and Farsi in MQL5 source is an encoding risk.

## The file — what the journal reads

```
broker_day,symbol,kind,price,touches_48h,label,computed_at
2026-11-09,XAUUSD,CTX,,,RANGE;ratio=0.4257;move_atr=8.01;atr5=4.27;atr1=1.62;m5_bars=102;close=4100.13,2026-11-09T09:30:00
2026-11-09,XAUUSD,PDH,4107.05,2,,2026-11-09T09:30:00
…
2026-11-09,XAUUSD,RN,4050.00,,below,2026-11-09T09:30:00
#end,7
```

`#end,<n>` makes a half-written file wait; `computed_at` is the freeze, not the clock, so a re-attach writes the same
bytes. A day with fewer than 60 window bars writes no file and draws nothing (`PREP: unknown - …`).

`close=` is the 09:30 close the window froze on (UX-8 A4): the journal grades each level of a trend day by which side
of it the level stands. **A journal older than UX-8 refuses a file with it** — release the journal first, then recompile
this indicator. A journal from UX-8 on reads a file with or without it.

`touches_48h` keeps its name — the journal checks the header byte for byte — but since **1.02** (GREEN-4, D-982) it
counts over the previous trading day and today up to 09:30, not 48 clock hours. **Recompile 1.02 before 09:30 or after
your day end:** attached after the freeze, it writes today's file again with the new counts, and the journal keeps the
morning's file and refuses the second (`prep: … not taken — DIFFERS` in the server log). The next day is normal.

## Plan lines — your #plans on the chart (PLAN-LINES-1)

In the journal, an open #plan's row has **«نمایش روی چارت»** (the ★ row's chart icon since UX-10A item 9; it was in the
«…» menu before). Tick it, and within about six seconds (the journal's five-second pass, then this indicator's
one-second timer — 1.03; 1.02 read every five) the plan is on this chart:

- `HP_PLAN_<id>_E` (entry, yellow), `_S` (stop, red), `_T` (target, green) — horizontal lines, labelled
  `LONG 10:42 E 4107.05`: the side, the card's own time, the line, the price. A plan with no stop has no S line.
  Solid = a price you typed; dotted = the «≈» entry or stop a prep plan's text gives while its box is empty (UX-8 A1b).
- They go when the row goes: untick it, or the plan is withdrawn («این پلن را کنار گذاشتم»), «از دست رفت», closed by
  MetaTrader, or filled — a filled plan's lines are MetaTrader's own order lines. A plan sent and still pending stays.
- **One line at a time** (UX-11 item 3, journal only — this indicator is unchanged): the journal's «پنل پلن‌ها» switches
  each plan's entry, stop and target on its own; a line switched off is simply not in the file, so its `HP_PLAN_<id>_<kind>`
  goes on the next timer, as any row that leaves does (self-test L3).
- The file the journal writes (one per account and symbol; nothing in it is ever an order):
  ```
  #hamrah-plans v1,<login>,XAUUSD,2026-11-11
  plan_id,label,side,kind,price,source
  <card id>,LONG 10:42,LONG,E,4107.05,field
  #end,1
  ```
- **A file not written on today's broker day draws nothing** — the journal re-stamps it at broker midnight while it
  runs, so if the journal is down the lines go by the next broker day. A half-written file waits; a price finer than
  this chart's digits is not drawn, and the Experts tab says so once.
- **1.03, the order's two levels** (PLAN-CANCEL-1B items 1–4): when you tick «روی چارت» in the send dialog,
  `HP_PLAN_<id>_C` (crimson, dotted) is the order's cancel level while the order may be in MetaTrader, and `HP_PLAN_<id>_I`
  (medium purple, dotted) the plan's invalidation while that order or a trade from the plan is open — labelled
  `LONG 10:42 CANCEL 4103.50`, `… INVAL 4098.20`. 1.02 refuses those two rows (one line in the Experts tab) and draws the rest.
- The prep lines, the corner and the alerts are untouched by any of this.

## Your levels — «سطوح» (1.03, CHART-1)

Paste or type levels in «پنل پلن‌ها» → «سطوح»: the journal writes `prep\levels_<login>_<SYMBOL>.csv` at once, and within
about a second they are on the chart — a price as a line `HP_LVL_<id>`, a range as its two edges and a band between them
(`_U`, `_B`), drawn behind the candles. Colour and dash by kind: resistance hot pink, support deep sky blue (dashed),
zone silver with its band, note grey (dotted), no kind white smoke (dash-dot). The text is your meaning as typed, or the
price alone (`LevelText`). A level ends with its broker day unless you kept it («بعد از امروز بماند»). Removing a level in
the journal removes its objects on the next second — **only names under `HP_LVL_`; nothing of yours, never a file**.

## Today's high and low (1.03)

`ShowDayHighLow` (or the switch in «اندیکاتور»): `HP_DAY_H` and `HP_DAY_L`, aqua, `DH 4112.30` / `DL 4088.10` — the
highest high and lowest low of today's M1 bars, the forming bar included, recomputed every second. "Today" is the
prep's own day by `BrokerDayEnd`, the day PDH and PDL are the previous day of, so the two pairs never disagree. Never
written to the 09:30 file, never an alert.

## 1.03 — release the journal first, then compile, then re-attach

1. **The journal's release first** (its release line). 1.02 keeps working against the new journal: it draws E, S and T as
   today, refuses a C or I row once in the Experts tab, and never opens the levels or settings files; «اندیکاتور» says it
   has not seen 1.03 yet.
2. Copy the seven files (Install, step 1) over the old ones, open `HamrahPrep.mq5` in MetaEditor, **Compile** — 0 errors —
   then `PrepSelfTest.mq5`, and run the self-test (below): `29 cases, 0 failed.`
3. **Re-attach it on every chart** that runs it — Alpari and FeneFX, M1 and M5: remove HamrahPrep from the chart and drag
   it on again, so the new inputs take their defaults. Its corner and lines come back at once; «اندیکاتور» lists the chart
   within five seconds.
4. Removing it writes «stopped» in its status file — the tab says «برداشته شد HH:MM».

## The self-test — before attaching

1. Copy the six files of `indicator\tests\fixtures\` into `Common\Files\HamrahJournal\prep\selftest\` (create the folder
   if it is not there) — **never into `prep\` itself**: four of them are named as the journal's own files, and the
   journal would empty them on its next tick. They are the journal's files byte for byte (CHART-1, D-1130).
2. Drag **PrepSelfTest** (Navigator → Scripts → HamrahJournal) onto an **XAUUSD** chart. It draws and places nothing.
3. The Experts tab prints one line per case — F1-prices, F1-context, F1-round, F1-touches, F2, F3, F4, F4-red-proof,
   F5-bytes, F5-alerts, CTX-close, B1, B2-day-end, B2-monday, B2-monday-touches, B3, L1-parse, L2-draw, L3-remove,
   L4-stale, L5-cancel-inval, L6-levels-parse, L7-levels-draw, L8-levels-remove, L9-levels-stale, L10-settings,
   L11-status-bytes, L12-day-hl, R1-selftest-read — then `PrepSelfTest: 29 cases, 0 failed.` on Alpari's XAUUSD
   (26 cases where F1 is one SKIPPED line). **Every line must PASS.**
   - **L5–L12** (1.03, CHART-1) run on the journal's own byte fixtures, built into `PrepFixtures.mqh` by
     `server\dev\chart-fixtures.ts`: the plans file's cancel and invalidation lines, his levels (Farsi read from the
     UTF-8 bytes), the settings, the status file the journal reads — byte for byte — and today's high and low.
   - **R1** reads the fixtures you copied in step 1 back, byte for byte, as the indicator reads a journal file. A FAIL
     names the files it did not find there.
   - **F1** is 2026-11-09 on this chart's own history, settled from the connector's M1 bars (NOTE-1A, D-963): close
     4100.13; touches at the 09:30 freeze over Friday and Monday (D-982) PDH 8 · PDL 1 · OR-H 3 · OR-L 6 — the old 48 h
     read Monday alone, 4 · 0 · 3 · 1. On a chart without that day, or another broker's, it is one SKIPPED line — never
     four false FAILs.
   - **B2-monday-touches** (D-982): on a Monday Friday's touch counts, Thursday's only with `TouchLookbackDays = 2`, and
     a Saturday bar counts for nothing.
   - **CTX-close** (UX-8 A4): the CTX line ends with the 09:30 close.
   - **L1–L4** are the plan lines (below): the journal's file read, drawn, removed, and a stale one drawing nothing.
   - **F2** is SIG-A's own fixture day (2026-10-09, UP 0.77 · 11.9); `pnpm verify` holds that its figures are SIG-A's.
   - **F4-red-proof** passes when moving the window's end one bar later *changes* the result — proof F4 can fail.
4. Copy `Common\Files\HamrahJournal\prep\selftest\selftest-result.txt` into the journal's `indicator\tests\selftest-output\` and paste the
   lines into the session that asks for them.

## V-PREP-1 — your check (spec §9)

On **Alpari and FeneFX**, for **three days you name**: the lines' prices against MT5's own bars — PDH/PDL against the
previous day's D1 high/low (by the broker day end), OR-H/OR-L against the highest high and lowest low of the M5 bars
01:00–09:25, and the corner's ratio against the CTX-1 proposal line in the journal (within 0.01; the card warns
«اختلاف محاسبه با اندیکاتور — یکی خطا دارد» when they are further apart). The indicator computes only the current day,
so the three days are three mornings as they come; F1 is the one past day it reads (2026-11-09).

And once per terminal: the price digits the chart shows must not be more than the journal's instrument holds (Settings →
«حساب» → instruments — XAUUSD at 2 decimals takes `4107.05`, never `4107.055`). A finer price makes the journal refuse
the whole file every day; the server log says `prep: <file> not taken — PRECISION: <figure>`, and no card comes.
