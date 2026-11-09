# Hamrah Prep (indicator)

`HamrahPrep` does stage 1 of your pre-market routine (`playbook\MARKET_PREP.md` §1) by itself: at the close of the
09:25 M5 bar it reads the 01:00–09:30 window, yesterday's high and low and the last 48 hours of M1, and

- draws six lines on the chart — **PDH, PDL, OR-H, OR-L** (solid, with `xN` touches) and **RN** above and below, plus
  **MM** on a trend day (dotted) — and a two-line label in the top-right corner;
- sounds the terminal's **Alert** when the price comes within 1 × ATR5 of PDH, PDL, OR-H or OR-L — once per level and
  side a day, again only after the price has left by 2 × that distance. An `Alert` is the terminal's popup and sound
  only: it sends **no phone push** (that would need `SendNotification`, which the guard refuses until you rule on it);
- writes **one file** for the journal: `Common\Files\HamrahJournal\prep\<login>_<SYMBOL>_<YYYYMMDD>.csv`. The journal
  reads it within five seconds and writes the card «پرپ خودکار 09:30».

It is an **indicator, not an EA**: it places, changes and removes nothing, and sends nothing anywhere.
`shared/indicator-guard.ts` reads its source in every `pnpm verify` and fails on any name that could do more. The
recorder and the executor are untouched. It computes **once a day**, from closed bars only: before 09:30 the corner says
`PREP: waiting for 09:30 close`; at your broker day's end everything is cleared and it waits for the next day.

## Install (once — you do this; a session never touches the terminal)

1. Copy four files into each terminal's data folder (MetaEditor → File → Open Data Folder → `MQL5\`):
   - `HamrahPrep.mqh` and `tests\PrepFixtures.mqh` → `MQL5\Include\HamrahJournal\`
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
| `TouchTolAtr1` · `TouchLookbackHours` | 1.0 · 48 | A touch: an M1 bar within 1 × ATR(14, M1) of the level that does not close beyond it; touches 5+ bars apart are separate. |
| `AlertNearLevel` · `AlertDistanceAtr5` | true · 1.0 | The Alert, and its distance in × ATR(14, M5). |
| `WriteCsv` | true | Write the journal's file. |
| `ColorTradable` · `ColorMagnet` · `ObjPrefix` | grey-blue · grey · `HP_` | Looks; every object it draws starts `HP_`. |

`LabelLang` (Farsi chart labels) is not here yet: your answer is pending, and Farsi in MQL5 source is an encoding risk.

## The file — what the journal reads

```
broker_day,symbol,kind,price,touches_48h,label,computed_at
2026-11-09,XAUUSD,CTX,,,RANGE;ratio=0.4257;move_atr=8.01;atr5=4.27;atr1=1.62;m5_bars=102,2026-11-09T09:30:00
2026-11-09,XAUUSD,PDH,4107.05,2,,2026-11-09T09:30:00
…
2026-11-09,XAUUSD,RN,4050.00,,below,2026-11-09T09:30:00
#end,7
```

`#end,<n>` makes a half-written file wait; `computed_at` is the freeze, not the clock, so a re-attach writes the same
bytes. A day with fewer than 60 window bars writes no file and draws nothing (`PREP: unknown - …`).

## The self-test — before attaching

1. Drag **PrepSelfTest** (Navigator → Scripts → HamrahJournal) onto an **XAUUSD** chart. It draws and places nothing.
2. The Experts tab prints one line per case — F1-prices, F1-context, F1-round, F1-touches, F2, F3, F4, F4-red-proof,
   F5-bytes, F5-alerts, B1, B2-day-end, B2-monday, B3 — then `PrepSelfTest: 14 cases, 0 failed.`
   - **F1** is your hand numbers for 2026-11-09 on this chart's own history; on a chart without that day it says
     SKIPPED. Its prices are one broker's: on the other broker F1-prices may fail — that is V-PREP-1's question, not a
     defect.
   - **F2** is SIG-A's own fixture day (2026-10-09, UP 0.77 · 11.9); `pnpm verify` holds that its figures are SIG-A's.
   - **F4-red-proof** passes when moving the window's end one bar later *changes* the result — proof F4 can fail.
3. Copy `Common\Files\HamrahJournal\prep\selftest\` into the journal as `indicator\tests\selftest-output\` and paste the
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
