# Hamrah Recorder (EA)

The recorder writes your stop/target changes and closing deals to a file, so the journal can later show
**"stop when set"**, **"seen at startup"** and **"stop at close"** (HAMRAH_DAY_SYNC_SPEC Addendum A).
It **watches only**: `shared/recorder-guard.ts` refuses every name that could trade, and `pnpm verify` runs it.
Since version 1.10 it also sends the journal's alerts to your phone — see "Version 1.10" below — since 1.20 it
takes a chart picture at every fill for the card ("Version 1.20"), and since 1.30 it exports the high-impact news
calendar for the journal's news alerts ("Version 1.30"); since 1.40 that calendar reaches five weeks back too, so the
journal can mark news days ("Version 1.40"); since 1.50 it writes medium-impact releases too, each named, for the
day's news line only ("Version 1.50").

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

## Version 1.10 — the journal's alerts on your phone (5L-A-2)

The recorder now also **carries the live guard's alerts**: a level-2 alert becomes a push on your phone, and a
level-3 alert also raises MetaTrader's own alert window and its sound. The journal decides everything. The EA sends
what it is given and decides nothing; it still cannot trade, and the same scan proves it in `pnpm verify`.

**Once, before anything else:** your MetaQuotes ID is in Tools → Options → Notifications, with **Enable Push
Notifications** ticked (V3 passed there on 2026-10-09).

### Install 1.10

1. Copy `HamrahRecorder.mq5` over the old one (same folder as above), open it in MetaEditor, press **Compile**.
   Expect **0 errors, 0 warnings**. **If it does not compile, stop and paste the errors: no session can compile
   MQL5, so this is the first time this code meets the compiler.**
2. Remove the old EA from its chart and attach the new one. Allow Algo Trading stays **unticked**; the toolbar
   button stays **off**.
3. The Experts tab prints
   `HamrahRecorder 1.10: started. Algo trading allowed for this EA = false … Phone notifications enabled in the terminal = true.`
4. Within 5 s `notify-reader-53196379.csv` appears beside the event files, one line `v1,<number>`, rewritten every 5 s.

### Measure before relying on it

Run these from the journal's folder in PowerShell. `pnpm notify:test` only appends test lines to the queue file; it
stops and starts nothing.

- **V3b — a push arrives with algo trading off.** With both switches off: `pnpm notify:test 53196379`.
  Expected within 10 s: the phone shows `Hamrah test 1 of 1 - level 2`, and `notify-sent-53196379.csv` gains two
  lines: `v1,<id>,claim`, then one ending `,1,0,0` (pushed, no error, no terminal alert). **If only the claim line
  appears and no push arrives, report that** — it means the EA read the line and the push did not go out. **A line ending `,0,<code>,0` is a failure with MetaTrader's
  code** (4517 = notifications not set up in the terminal). Report the line.
- **Level 3 — the terminal's alert and sound.** `pnpm notify:test 53196379 1 3`. Expected: the push, **and** the
  terminal's Alert window with the same text, **and** a sound; the sent line ends `,1,0,1`.
- **V6 — the rate.** `pnpm notify:test 53196379 8`. Eight lines at once is the most the journal ever writes in a
  minute. Expected: 8 pushes about 5 s apart, 8 sent lines all `,1,0,0`, and **no** `refused for now (error 4518)`
  in the Experts tab. Report how many arrived and any 4518.
  *Optional, and only if you want to see the limit itself:* `pnpm notify:test 53196379 15`. MetaTrader documents
  10 pushes a minute and says it may switch the function off for a terminal that goes over, so this run is expected
  to print `error 4518` for a while and then finish. If pushes stop arriving afterwards, say so.
- **Sent once.** `pnpm notify:test 53196379 3`, and after the **first** push arrives remove the EA from the chart;
  wait 15 s; attach it again. Expected: pushes 2 and 3 arrive, push 1 does **not** arrive again, and the sent file
  has each line id once.
- **The whole chain (T, the Windows notification).** After the journal has been restarted on this version: open a
  small demo trade with **no stop** and leave it. Expected after 60 s: a line `R3 … has had no stop for 1 min` on
  today's page, **a Windows notification** titled *Hamrah Journal* (shown under the name "Windows PowerShell"), and
  the push `Hamrah L2: R3 XAUUSD has no stop for 1 min` on the phone; the same again every 60 s until you set the
  stop. **If the line and the push appear and the Windows notification does not, report exactly that** — it is its
  own ruling (Focus Assist and the notification settings for "Windows PowerShell" are the first things to look at).

Any failure comes back as a ruling. Nothing is worked around.

### Two checks before the budget's last numbers are trusted (5L-B1)

Neither needs the recorder, and neither stops or starts anything. Both are read off the terminal by you.

- **V7 — when the broker's day ends (Alpari demo, 53196379).** The journal cannot read this from MetaTrader, so R14
  ("a position is still open before the broker's day ends") is **off** until you type the time into the thresholds
  form, in the box *Broker's day ends at*.
  1. Market Watch → right-click XAUUSD → **Specification** → *Sessions*. Note the last minute of the **Trade** session
     of an ordinary weekday (for example `01:02-23:58`).
  2. On the demo, open 0.01 lot of XAUUSD with a stop at about **23:50** on the Market Watch clock (server time) and
     leave it. Watch the **Swap** column of the Trade tab. Note the Market Watch time at which it leaves `0.00`.
  3. Close the position.
  Expected: the swap appears at or just after `00:00` server time, and the trade session ends a few minutes before
  it. **Type the earlier of the two times** into the box (broker server time, `HH:MM`): that is the last moment you
  can still close. **If the swap appears at any other time, or the session ends more than a few minutes before it,
  report both times** — which of them R14 should count down to is then a ruling.
- **V8 — closing costs what opening did.** The budget counts, for every open position, the commission its opening
  deal paid as the cost of closing it. In the terminal's **History → Deals** (columns *Commission*, *Direction*),
  compare the `in` and the `out` deal of three closed XAUUSD positions that were closed whole.
  Expected: the two commissions of each position are equal. **Any difference — or a commission charged on one side
  only — comes back as a ruling**; until then the budget's "risk used" is wrong by that difference per open position.

**Known.** The EA writes a **claim** into the sent file before it pushes a line. If the terminal closes between the
push and its acknowledgement, the next start finds the claim and does **not** push the line again — so that one
alert may have reached your phone and still read "not sent to your phone" in the journal. That is the chosen side:
never twice. Neither file is ever trimmed; they grow by two short lines per push.

### The three notify files

```
notify-queue.csv           the journal appends      v1,<line_id>,<login>,<level 2|3>,<not_after_gmt>,<text>,end
notify-sent-<login>.csv    the EA appends           v1,<line_id>,claim            (before it sends)
                                                    v1,<line_id>,<pushed 1|0>,<error>,<alerted 1|0>
notify-reader-<login>.csv  the EA rewrites (5 s)    v1,<gmt_seconds>
```

- The EA sends a line **only** for its own login, **only** while GMT ≤ `not_after` (ten minutes after it was
  written), and **never** when its id is already in the sent file. A line whose last field is not `end` is still
  being written and waits for the next pass.
- One push per timer pass. Errors 4515 and 4518 are retried until the line's time is up; any other refusal is
  acknowledged at once with its code, and the journal shows that alert as **not sent to your phone**.
- On an account where expert advisors are forbidden no reader file ever exists, so the journal queues nothing for
  it and says so once on the day view. The Windows notification and the line on the page still appear.
- The journal's side is `shared/live-guard/notify/` and `server/live/deliver.ts`.

## Version 1.20 — a chart picture at every fill (5L-C)

At every **live** fill (an entry, and each exit) the recorder takes a picture of the **first open chart of that symbol
at M1, and the first at M5**, 1280 × 720. It opens no chart and changes none: keep an M1 and an M5 chart of XAUUSD open
(any window, any layout) and those are the ones it shoots. The journal puts the pictures on the `#trade` (entry) or
`#result` (exit) card, as ordinary images — you delete one the way you delete any image, and it never comes back.

How the picture travels, because MetaTrader allows nothing else: a chart picture can only be written into **this
terminal's own** `MQL5\Files` folder. The EA writes it to `MQL5\Files\HamrahJournal\shots\`, then **moves** it to
`%APPDATA%\MetaQuotes\Terminal\Common\Files\HamrahJournal\shots\`, where the journal takes it (and removes it from the
folder once it is on the card). The guard in `pnpm verify` allows exactly these two names, `ChartScreenShot` and
`FileMove`, and only into that folder (owner's ruling, 2026-10-14, D-546); nothing that can trade was added.

```
<login>-<deal>-<M1|M5>-<entry|exit>.png   the picture, e.g. 96938-387001234-M5-entry.png
<login>-<deal>-<M1|M5>-<entry|exit>.txt   no picture, and why:  v1,<no-chart|failed>,<error>,<broker time>,<symbol>,end
```

A note becomes **R21** on the day view: *"No M5 picture of XAUUSD at the entry: no M5 chart of it was open in
MetaTrader."* — level 1, a line in the journal only, never your phone. A fill made while the EA was off has no picture:
a picture taken later would show the wrong moment.

### Install 1.20

1. Copy `HamrahRecorder.mq5` over the old one (same folder as above), open it in MetaEditor, press **Compile**.
   Expect **0 errors, 0 warnings**. **If it does not compile, stop and paste the errors** — no session can compile MQL5.
2. Remove 1.10 from its chart and attach 1.20. Allow Algo Trading stays **unticked**; the toolbar button stays **off**.
3. The Experts tab prints `HamrahRecorder 1.20: started. Algo trading allowed for this EA = false …`.
4. Open (or keep open) one **M1** and one **M5** chart of XAUUSD.

### V4 — measure before relying on it

On the demo, with the journal running (restarted on this version):

1. **Terminal in front.** Open 0.01 lot of XAUUSD. Expected within ~10 s:
   - the Common `shots\` folder briefly holds `96938-<deal>-M1-entry.png` and `…-M5-entry.png` (it may already be
     empty again: the journal takes them);
   - the `#trade` card shows **two pictures**; open them: each is the chart at the moment of the fill, 1280 × 720.
2. **Terminal minimized.** Minimize MetaTrader, wait 10 s, then close that trade from the **phone app** (the terminal
   stays minimized). Expected: the `#result` card gets its two `…-exit.png` pictures, and they show the chart, not a
   black or empty image. **A black or empty picture here is V4 failing — report it with the picture.**
3. **Chart not open.** Close the M5 chart, open and close another 0.01 lot. Expected: only the M1 pictures; a line
   `R21 … no M5 chart of it was open` on today's page; the Experts tab says `no M5 chart of XAUUSD is open`.
4. **The Experts tab must not show** `did not reach the Common folder` or `picture … failed (error …)`. If it does,
   paste the line: the number is MetaTrader's error, and it decides the next step.

Report each as **pass** or **fail**. Any failure comes back as a ruling; nothing is worked around.

## Version 1.30 — the news calendar (5L-D)

Python's MetaTrader5 package cannot read MetaTrader's economic calendar; only MQL5 can. So, at its start and every
hour, the recorder reads the **high-impact releases with an exact time over the next seven days** — with
`CalendarValueHistory`, `CalendarEventById` and `CalendarCountryById`, which only read — and rewrites one file:

```
%APPDATA%\MetaQuotes\Terminal\Common\Files\HamrahJournal\calendar-<login>.csv
#hamrah-calendar v1,<written, broker time>
v1,<value_id>,<event_id>,<broker time>,<currency>,<code>,<name>,end      one line per release
#end,<number of release lines>
```

The journal server reads it every 5 s (owner's ruling in 5L-D's plan, D-549 — the connector is unchanged) and warns
**15 and 5 minutes before** a release on a currency your account trades (R22, level 2: the day view, Windows and your
phone), and shows the **news window** from 15 before to 15 after (R23, level 1). «نادیده» on the row silences that
release. Times are the trade server's — V5 measured FeneFX at UTC+3. A failed read or write prints one line in the
Experts tab and is tried again a minute later.

### Install 1.30

1. Copy `HamrahRecorder.mq5` over the old one, open it in MetaEditor, press **Compile**. Expect **0 errors,
   0 warnings**. **If it does not compile, stop and paste the errors** — no session can compile MQL5.
2. Remove 1.20 from its chart and attach 1.30. Allow Algo Trading stays **unticked**; the toolbar button stays **off**.
3. The Experts tab prints `HamrahRecorder 1.30: started. Algo trading allowed for this EA = false …`.

### V5b — measure before relying on it

1. Within a few seconds of attaching, `Common\Files\HamrahJournal\calendar-<login>.csv` exists. Open it in Notepad
   (read only — close it again): the first line is `#hamrah-calendar v1,…`, the last `#end,<n>`, and between them this
   week's high-impact USD releases, the same ones the terminal's **Calendar** tab shows with three bars.
2. Pick one line and compare its time with the Calendar tab: the number is the broker's time as Unix seconds, and
   converts to the time the Calendar tab shows for that release (UTC+3 on FeneFX).
3. With the journal running on the new build, today's page does **not** say "No news alerts on this account".
4. Fifteen minutes before the next high-impact USD release: an R22 line, a Windows notification and a phone push.
5. **The Experts tab must not show** `the news calendar could not be read` or `calendar-… could not be written`. If it
   does, paste the line.

Report each as **pass** or **fail**.

## Version 1.40 — the calendar reaches back (WRAP-2)

1.30 read the calendar from **an hour before now** to a week ahead, so a release left the file an hour after it was
out — the journal could not keep today marked as a news day, and could never mark a past one. 1.40 reads from
**35 days back** to 7 days ahead, with the same three calendar functions (still read only), and its header says the
range it read, so the journal knows which days the file covers whole:

```
#hamrah-calendar v2,<written>,<from>,<to>      broker times, Unix seconds
```

The release lines and `#end` are unchanged. A day the file does not cover whole is **unknown** to the journal — no
badge — never "no news". The journal still reads a 1.30 file.

### Install 1.40

1. Copy `HamrahRecorder.mq5` over the old one, open it in MetaEditor, press **Compile**. Expect **0 errors,
   0 warnings**. **If it does not compile, stop and paste the errors** — no session can compile MQL5.
2. Remove 1.30 from its chart and attach 1.40. Allow Algo Trading stays **unticked**; the toolbar button stays **off**.
3. The Experts tab prints `HamrahRecorder 1.40: started. Algo trading allowed for this EA = false …`.

### Check — after attaching

1. Within a few seconds `Common\Files\HamrahJournal\calendar-<login>.csv` is rewritten. Open it in Notepad (read
   only — close it again): the first line is `#hamrah-calendar v2,<three numbers>`, the last `#end,<n>`, and the lines
   now include last weeks' releases as well as the coming week's.
2. **The Experts tab must not show** `the news calendar could not be read`. If it does, paste the line.

Report each as **pass** or **fail**.

## Version 1.50 — medium-impact releases too (GREEN-4)

1.40 wrote the high-impact releases only. 1.50 writes the **medium** ones too (MetaTrader's `MODERATE`), each line
naming its importance, so the journal's news line can mark every event of the day — ● high, ○ medium. **Only a
high-impact release acts in the journal**: R22 and R23, the news weight and the plan grade («نزدیک خبر»), the prep
grade's ±30 minutes, SIG-A's ±15-minute block, the prep card's windows and a day's «خبر» badge all read high ones only.
A medium release blocks, grades, sizes, warns and silences nothing (D-985).

```
#hamrah-calendar v3,<written>,<from>,<to>                                        the header, as v2's
v2,<value_id>,<event_id>,<broker time>,<currency>,<code>,<name>,<HIGH|MEDIUM>,end  one per release
#end,<n>
```

A new header, not a new field under v2, on purpose: a journal older than GREEN-4 reading v2 lines of nine fields would
skip every one and say "no news today". Under v3 it reads the file as not whole and says the calendar is unavailable —
never an all-clear. A 1.30 or 1.40 file still reads, every release in it high-impact.

### Install 1.50 — after the journal's release, never before

1. **Release the journal first** (`scripts\release.ps1`). A journal from before GREEN-4 does not know v3: within two hours
   its day view says the calendar is stale and the news weight is «نامعلوم», and after any restart it has **no R22 or
   R23 at all** until the release. A GREEN-4 journal reads a 1.40 file exactly as today.
2. Copy `HamrahRecorder.mq5` over the old one, open it in MetaEditor, press **Compile**. Expect **0 errors,
   0 warnings**. **If it does not compile, stop and paste the errors** — no session can compile MQL5.
3. Remove 1.40 from its chart and attach 1.50, with no position open. Allow Algo Trading stays **unticked**; the toolbar
   button stays **off**.
4. The Experts tab prints `HamrahRecorder 1.50: started. Algo trading allowed for this EA = false …`.

### Check — after attaching

1. Within a few seconds `calendar-<login>.csv` is rewritten: its first line is `#hamrah-calendar v3,<three numbers>`, and
   its lines end `,HIGH,end` or `,MEDIUM,end`. Open it in Notepad (read only — close it again).
2. The day's news line shows a filled mark before each high-impact release and a hollow one before each medium release
   when opened; the (i) beside «برنامهٔ خبر» explains the two.
3. A medium release fires no R22, opens no window, and leaves the size's news weight at 1.00.
4. **The Experts tab must not show** `the news calendar could not be read`. If it does, paste the line.

Report each as **pass** or **fail**.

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
