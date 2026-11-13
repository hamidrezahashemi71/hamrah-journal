# HAMRAH SIM — the replay connector's contract (SIM-0, 2026-10-23)

The design is `C:\Forex Trading\HAMRAH_SIMULATOR_FEASIBILITY.md`; its §3 is binding. This file freezes what SIM-1 builds
against: **the replay connector is the real connector, endpoint by endpoint, plus one rule — nothing after the simulated
clock.** The journal is not changed to run in SIM; it is started a second time, pointed at the replay.

The contract is proved, not described: `server/sim/replay-contract.test.ts` replays a recording of the real connector
(`server/sim/fixtures/`) against the replay under test. SIM-0 pointed it at a test-only stub; since SIM-1 it runs the
Python replay connector (`sim/replay/`, D-728) — the real connector's own code over a simulated terminal — with the
recording as its market (`tape.py`, D-730). Rules are numbered;
a rule is changed by a decision in ARCHITECTURE.md §6, never by a SIM-only edit to the journal (feasibility §5: a feature
that exists only in SIM is a smell).

## 1. Clock

- **SIM-K1** — The simulated clock `T` is **broker-clock seconds**: the broker's wall clock written as if it were UTC, the
  clock every `*_unix` / `time` / `quote_time` field of the real connector is on (`shared/broker-clock.ts`). Real UTC
  appears in one place only, `clock.samples[].host_unix_ms` (SIM-C9).
- **SIM-K2** — `T` advances in whole M1 bars when playing; `step` and the jumps land on a bar's opening minute.
- **SIM-K3** — Clock API, an interface only in SIM-0 (SIM-1 implements it, SIM-3 puts it in the header):

  | call | effect |
  |---|---|
  | `play()` / `pause()` | `T` advances / stops |
  | `speed(1 \| 5 \| 30 \| 'bar-step')` | simulated seconds per real second; `bar-step` advances only on `step` |
  | `step()` | `T` += one M1 bar |
  | `jumpToNextDay()` | `T` = the next trading day's first bar of the session window |
  | `hideDates(on)` | the journal shows no calendar date for the day being played (SIM-3) |
  | `seek(t)` | `T` = `t`, any second at or after the market's first — a recording's answers are at arbitrary seconds (SIM-1) |
  | `now()` | `T` |

  SIM-1 serves it on the replay as `GET /sim/clock` (the anchor below, T, the offset, the played symbol, the spread's
  source, and — since SIM-2 item 00 — the played symbol's `quote` at T as `/quote` serves it, SIM-B3, for the
  transport bar; null before the first bar, D-743) and `POST /sim/clock` with `{op: play | pause | step | next_day}`, `{op: speed, speed: 1 | 5 | 30}`,
  `{op: seek, t}` or `{op: hide_dates, on}`; anything else is a 400. Not part of the connector's contract — the
  journal's readers never call it. `step` lands on the next bar the file holds after `T`, across any gap; `next_day`
  on the first bar at or after 01:00 of the next day the file has bars on. A day starts paused at its 01:00, or at
  its first bar when nothing was quoted by 01:00. `bar-step` is `pause` + `step`.
- **SIM-K6 — T is computed from an anchor, never ticked** (D-733). The replay holds `{t, wall_ms, speed, playing,
  hide_dates}`; `T = t` paused, `T = t + 60 × ⌊(wall − wall_ms) × speed / 60 000⌋` playing. Every control replaces
  the anchor. `clockAt` (`shared/sim/clock.ts`) is the twin of `clock_at` (`clock.py`), so the SIM journal computes
  the same T from the same anchor without a round trip per read.

## 2. Endpoints — the real connector's contract

`connector/src/hamrah_journal_connector/server.py` is the reference. GET only, loopback only, JSON bodies. Errors as the
real one: **400** `{ok:false,error}` for a malformed query, **404** `{ok:false,error}` for an unknown path, **503**
`{ok:false,reason:"terminal",error}` when there is no terminal, **502** `{ok:false,reason:"conversion",error}` for a
refused conversion. The journal's readers map these (absent / refused / unreadable) and are not changed.

| # | endpoint | query | journal's schema (the contract) | journal callers |
|---|---|---|---|---|
| SIM-C1 | `GET /snapshot` | — | `TerminalSnapshotSchema` (`shared/schemas/terminal.ts`) | `server/terminal/connector.ts` `read`; `http/terminal.ts`, `http/reconciliation.ts` |
| SIM-C2 | `GET /symbol` | `name` | `BrokerSpecSchema` (`shared/schemas/instrument-spec.ts`) | `connector.ts` `readSpec`; instrument confirm / define |
| SIM-C3 | `GET /deals` | `from`, `to` (broker s, `from < to`) | `DealsSnapshotSchema` (`shared/schemas/deal.ts`) | `connector.ts` `readDeals` / `readHistory`; day sync, missing sync, excursion pass, the guard's deals cache |
| SIM-C4 | `GET /bars` | `symbol`, `from`, `to` (broker s, `from <= to`, both inclusive) | `BarsSnapshotSchema` (`server/terminal/bars-source.ts`) | excursion, GREEN-3 missed verdict |
| SIM-C5 | `GET /quote` | `name` | `BrokerQuoteSchema` (`shared/quote.ts`) | quote route, price alerts, the guard's prices |
| SIM-C6 | `GET /live` | — | `LiveSnapshotSchema` (`shared/schemas/live.ts`) | the guard's tick (every 5 s), position route |
| SIM-C7 | `GET /recorder-events` | `account` | `RecorderAnswerSchema` (`server/terminal/stop-files.ts`) | day sync, the guard's stop moves |
| SIM-C8 | `GET /terminal-log` | `account`, `date` | `LogAnswerSchema` (same file) | day sync |
| SIM-C9 | `GET /health` | — | `{ok, connector_version, commit, allow_list}` | not called by the journal; the replay answers it with `connector_version` suffixed `-sim` |

- **SIM-C10 — volatile fields.** "Answers bit-for-bit" means: the same status, and the same JSON value after these and
  only these are normalised — `clock.samples[].host_unix_ms` and `clock.recheck.host_unix_ms` (/deals: real UTC, the
  instant of the read), `terminal.build` (/snapshot). Byte formatting (Python's `", "` separators) is not contract; the
  journal reads JSON. Anything else that differs is a contract break.
- **SIM-C11 — `/terminal-log` is always `{state:"absent"}` in SIM.** The log is the fallback for days before the recorder
  (D-373); in SIM the fake recorder is the live source from the first bar, so there is no log to serve and no
  look-ahead to guard in free text.
- **SIM-C12 — anonymised fixtures.** A committed recording carries no broker login, server or company (C2): they are
  replaced consistently — login → `10000001`, server → `SIM-Server`, company → `SIM Broker`, the terminal's name (which
  often carries the brand) → `SIM Terminal` — everywhere, file names
  inside `/recorder-events` included. `toFixture` (`server/sim/recording.ts`) refuses to write one in which any original
  survives.
- **SIM-C14 — on a bar-file day `/deals` always carries the played symbol's clock samples** (owner's ruling
  2026-10-23, D-732). The one deliberate difference from the real connector, which samples only the symbols of the
  deals it returns: without it a SIM account with no trade has no measured clock, and the journal judges nothing.
  The sample is read at `T − 1 s` and re-read at `T`: on a live bar the quote has moved (`quote_time − 1`, then
  `quote_time`), so `brokerClockFrom` measures exactly the configured offset; between bars it has not, and the journal
  refuses it as it refuses a shut market (`quote-not-advancing`). Every stamp is ≤ `T`. A recording's replay (the
  contract test's market) is exempt — it is the real connector, bit for bit.

## 3. Look-ahead — structural (SIM-L)

**No response may contain a bar, quote, deal, order, position or event whose time is after `T`.** The replay is built to
serve only from state at `T`; the contract test checks it again from outside (`server/sim/look-ahead.ts`, `lateItems`),
field by field, on every response, with the journal's own schemas:

| # | endpoint | must hold |
|---|---|---|
| SIM-L1 | `/bars` | every `bars[].time ≤ T` (the opening minute; the bar forming at `T` is allowed) |
| SIM-L2 | `/quote` | `quote_time ≤ T` |
| SIM-L3 | `/live` | every `positions[].opened_broker_time_unix ≤ T` |
| SIM-L4 | `/deals` | `deals[].broker_time_unix`, `balance_deals[].broker_time_unix`, `balance_deal_times[]`, `withheld_times[]`, `orders[].setup_unix`, `orders[].done_unix` (when set), `clock.samples[].quote_time`, `clock.recheck.quote_time` — each `≤ T` |
| SIM-L5 | `/recorder-events` | every event line's `broker_time_msc ≤ T × 1000` (lines read with `recorderEvents`, `shared/stops/recorder-file.ts`) |
| SIM-L6 | `/terminal-log` | `state` is not `present` (SIM-C11) |
| SIM-L7 | `/snapshot`, `/symbol`, `/health` | carry no time; the replay builds them from simulated state at `T`. **The guard cannot check these** — stated, not hidden. |

- **SIM-L8** — Only 200 responses are checked; an error body carries no market data.
- **SIM-L9** — A query may name a window reaching past `T` (the journal asks `/deals` for two days ahead, `dealWindowFor`);
  the answer is cut at `T`, the request is never refused for it.
- **Decided in SIM-1 (SIM-B2):** the bar forming at `T` is served as its open alone. The guard checks times, and a
  forming bar served whole has none after `T` — so SIM-B2 is held by its own test (red-proofed), not by `lateItems`.

## 3a. Bars (SIM-1, D-729)

- **SIM-B1 — the bar file is MetaTrader's own M1 export**: `<DATE> <TIME> <OPEN> <HIGH> <LOW> <CLOSE> <TICKVOL>
  <VOL> [<SPREAD>]`, tab-separated, CRLF or LF, broker time, spread in points. The recorder writes no bars, so there
  is no other format. Prices become integers at the symbol's digits at load, **rounded half away from zero** — our
  convention for the one decimal past the digits the export writes (his FeneFX gold file: `4659.005`; owner's first
  run F1, D-740); a cell that is not a number, not positive once rounded, or with more decimals than digits + 1 (a
  symbol whose `digits` is wrong) refuses the file by its line.
- **SIM-B2 — the bar forming at `T`** (`b ≤ T < b + 60`) is served as `{time: b, high: open, low: open}`, the one
  price known at `T` (owner's ruling 2026-10-23); a bar with `b + 60 ≤ T` is served whole.
- **SIM-B3 — the quote at `T`**: on a forming bar, `bid = open` at `quote_time = b`; between bars (a missing minute,
  a weekend), `bid = close` of the last bar at `quote_time = b + 59`, so it ages as a shut market's quote does.
- **SIM-B4 — `ask = bid + spread`**, the bar's own spread in points, or for a file without the column a configured
  constant. Every answer names the source in the header `X-Hamrah-Sim-Spread: file | constant=<points> | tape`, so
  no JSON body differs from the real connector's.

## 4. The fake recorder (SIM-1)

The same files, names and columns the real recorder and executor write under `Common\Files\HamrahJournal\`, written from
simulated state into the SIM data root's own folder (`HAMRAH_EXEC_FOLDER` and the recorder folder of the SIM instance —
never the real Common folder):

- **SIM-R1** `events-<login>-<YYYYMMDD>.csv` — `#hamrah-events v1`, `v1,<KIND>,<broker_time_msc>,<login>,<position>,<deal>,<symbol>,<sl>,<tp>`.
- **SIM-R2** `calendar-<login>.csv` — `#hamrah-calendar v3,…`, lines `v2,…,<HIGH|MEDIUM>,end`, `#end,<count>` since recorder 1.50
  (GREEN-4, D-984; v2 headers with `v1,…,end` lines still read, all HIGH) (`shared/news/calendar.ts`).
  **Not written in SIM-1** (D-731): there is no calendar of historical days to replay, and one of no events would
  say the day was quiet. News reads absent, which is true.
- **SIM-R3** `notify-reader-<login>.csv` / `notify-sent-<login>.csv` — so the journal sees a recorder present; the SIM
  instance never sends to Telegram or the phone: its folder is not the real recorder's (SIM-D6), so nothing it queues
  reaches the real recorder, and the SIM instance starts with its Telegram transport off.
- **SIM-R4** `exec\ack-<login>-<id>-<n>.txt` and `exec\heartbeat-<login>.txt` — exactly the protocol of
  `shared/executor/protocol.ts` (D-704: `end=1` last, CANCEL `target=`, FILLED `position=`, tickets as digits, requests
  handled in `created_broker` order). Written since SIM-2 by the EA's double (`sim/replay/hamrah_sim_replay/executor.py`,
  `ea_rules.py`, `ea_files.py`), in the folder `pnpm sim` names with `--exec-folder` — the SIM journal's own
  `HAMRAH_EXEC_FOLDER`, refused at start inside MetaTrader's Common folder like the recorder's (SIM-D6). The heartbeat
  says `mode=SIM`.
- **SIM-R5** `shots\` — not written in SIM.

## 5. Data separation

- **SIM-D1** — `account_type` gains `SIM` beside `DEMO`, `LIVE`, `PROP`. The migration is SIM-1's, handed over to the owner
  as every migration is (CLAUDE.md rule 19); SIM-0 changes no schema.
- **SIM-D2** — SIM runs only under its own `HAMRAH_DATA_ROOT` and its own port, never the journal on 8787 and never
  `data/`. A SIM account exists only in the SIM data root.
- **SIM-D3** — Exports carry `mode=SIM` (a **new** column, never a renamed one — C6); WORK exports carry `mode=WORK`.
- **SIM-D4** — STATS shows WORK and SIM side by side and **never merges** them into one figure. They live in two
  databases (SIM-D2): the side-by-side view opens the SIM root's database **read-only**, never writes to it, and never
  copies a row across.
- **SIM-D5** — The replay connector binds loopback on its own port, never 18813.
- **SIM-D6 — no SIM path reaches the real MetaTrader folder.** Today every Common-folder path (recorder events, calendar,
  notify, `exec\`, `shots\`) comes from `%APPDATA%` (`notifyFolder`, `execFolder`), and the connector URL falls back to
  18813. A SIM journal started that way would write `exec\` requests the real HamrahExecutor would **place on his real
  account**, queue pushes to his phone, and read his real recorder. So in SIM every one of those paths comes from one
  setting under the SIM data root, and the SIM instance **refuses to start** when any of them resolves under
  `%APPDATA%\MetaQuotes\Terminal\Common`, when `HAMRAH_CONNECTOR_URL` is unset or names port 18813, when its data root
  is `data/`, or when its port is 8787. SIM-1 proves each refusal with a test before anything else is built.
- **SIM-D7** — The WORK journal refuses to restore a backup holding an `account_type = 'SIM'` account, and refuses to
  start on a database holding one.
- **Since SIM-1 (D-734…D-739)** these hold in code, each with its test: the instance is `HAMRAH_INSTANCE=SIM`
  (`server/sim/instance.ts`), and its start refuses every collision of SIM-D2/D5/D6 before the port or the database;
  the recorder's folder is `HAMRAH_RECORDER_FOLDER` in SIM; migration 0045 admits SIM and the write routes take it only
  in SIM, and only it there; his journal refuses to start on, or restore, a SIM account, and the simulator refuses a
  backup of his accounts; `trades.csv` ends in `mode`. STATS (SIM-D4) is STATS-1's: since STATS-1A (D-893) a SIM account's «آمار» reads its own
  rows in mode SIM, and a report holding two modes or two actors is refused (`server/domain/stats/rows.ts`, `whoOf`).
  Since STATS-1B (D-907) «مکانیکی در برابر من» sets his SIM account's closed trades beside its twin's on the days the
  player placed a plan — each side's datasets read alone and checked by `whoOf`, two figures side by side, never one.
- **SIM-D8 — the SIM journal's clock is the replay's** (D-735): `server/sim/sim-time.ts` (a preload only `pnpm sim`
  passes) and the SIM page's `browser-clock.js` make `Date.now()` and the no-argument `new Date()` T less the broker's
  offset; nothing of his journal's code changes for it, and his page is served byte for byte.
- **Since DEPLOY-1 (D-969, D-970)** the simulator runs from whichever journal launches it — from his window, the live
  checkout `hamrah-live` (its `main.ts`, its migrations, its pinned Python) — and its journal is migrated by
  `scripts\release.ps1`, as `db:migrate --journal sim` in that checkout, checked on the SIM journal's own port; a SIM
  journal ahead of the code that starts it is refused, as his is.

## 6. Fill rules (SIM-2)

- **SIM-F1** — Bar-based: fills are judged on M1 bars; there are no ticks.
- **SIM-F2** — Bid is the bar's price; ask = bid + the file's spread for that bar. A BUY fills on ask, a SELL on bid.
- **SIM-F3** — A pending order fills when a bar's range crosses its price (BUY_LIMIT: ask low ≤ price; BUY_STOP: ask
  high ≥ price; the SELL pair mirrors on bid), at its price plus slippage (SIM-F6); never converted to market.
- **SIM-F4** — SL and TP by first touch; when both fall inside one bar, **SL first**.
- **SIM-F5** — Expiry honoured: an order not filled by `expires_broker` is removed and acked `EXPIRED`.
- **SIM-F6** — Slippage is a setting (points, default 0), applied against the trader, and reported with every SIM result
  and export, as the backtests report theirs.
- **Decided in SIM-2 (D-744…D-747)**, each held by a test (`replay-fills`, `replay-executor`, `replay-ea-rules`,
  `replay-money`, `sim-fills`, `sim-prop`):
  - Only **closed** bars fill (`b + 60 ≤ T`); an order meets every bar from its own setup minute on, however far one
    move of the clock reaches — a jump to the next day plays the bars it passes.
  - **The bar a position opened in judges its stop alone**: the bar shows the price passed the entry and the stop, not
    in which order, so the worse is taken; its target waits for the next bar. Gaps are not modelled (F3: at the level).
  - An exit is at the level moved by the slippage against him; profit is the journal's own `riskForVolumeMinor`
    arithmetic, signed by the side (a test agrees with it on 22,400 cases). **No commission, fee or swap** in SIM —
    so the SIM journal prices a first plan with zero commission before any deal shows one (D-747).
  - Equity = balance + the open positions' floating profit at the quote of T (SIM-B3) — what R30/R31 read.
  - The EA's rules are its own, ported (`ea_rules.py`, held byte for byte to his self-test output), with its default
    limits (0.20 lot, 1.00 %, two pendings) from `sim.json`'s `executor`; **STALE is a request file's real age** — on
    the simulated clock, at 30× and in whole minutes, every request would be stale.
  - A day's end is a broker's: pending orders live to their expiry or E-6's cancel, positions carry over. A plan with
    an order keeps its ticket and is not swept (D-708, unchanged); «از دست رفت» is his press.
  - **The manual trade (SIM-2b, D-748)**: `POST /sim/trade` on the replay — a market order at T's ask (BUY) or bid
    (SELL) ± slippage, with a stop and a target or none, refused as a terminal would; no request, no answer, so the
    journal records it «دستی». The SIM journal passes it through `/api/sim/trade`, which exists only in SIM.
  - **Slippage is reported** on `/sim/clock` (`slippage_points`), on the transport bar, and in `trades.csv`'s last column
    `slippage_points` (D-749) — empty in his journal's rows.
  - **The clock does not go back** once the account has traded (a 400): history cannot be un-traded. A restarted replay
    starts a fresh book on the same folder, so an order it had answered PLACED is answered REMOVED (D-746).

## 7. Recording a day

`pnpm sim:record --minutes <N> [--symbol XAUUSD] [--fixture]` (`server/dev/sim-record-day.ts`), with the real connector
and the terminal running:

- It **issues the GETs the journal's own client issues**, built the same way, at the guard's cadence: `/live` and
  `/quote?name=<symbol>` every 5 s; `/bars` (the last hour to `T`), `/deals` (`dealWindowFor` today) and
  `/recorder-events` once a minute; `/snapshot` and `/symbol` once. Never faster. GET only (`readOnce`).
- It is not a proxy between the journal and the connector: that would need the owner's journal restarted onto it
  (CLAUDE.md rule 18).
- Each exchange is a JSON line: `{v, seq, path, query, status, body, sent_host_ms, received_host_ms, clock_unix}`;
  `body` is the response text verbatim.
- **SIM-K4 — a recording's clock.** `clock_unix` is `T` for that response: the host instant it arrived plus the
  broker offset, rounded **up** to the second (`clockOf`). The offset is the largest floor seen so far, this answer's
  own included (`offsetFloorMs`): a quote is never ahead of the broker's clock, so `quote_time × 1000` less the host
  instant it was seen by (a `/quote`'s arrival, or a `/deals` clock sample's own `host_unix_ms`) is at most the true
  offset. Not `brokerClockFrom`'s quarter-hour grid: that is right for placing a deal on a day and up to 60 s too
  coarse for "nothing after now". The first read is a quote, so every answer has a clock; one that cannot be measured
  stops the run, as does a first quote implying an offset beyond ±14 h (a stale quote from a closed market); a
  recording with a null clock is not a fixture. The floor can trail the truth by a quote's staleness: a late item in a
  **real** recording is investigated as a finding, never absorbed by a slack.
- **SIM-K5** — At clock `T` the replay answers a request as the connector last answered it by `T`: two recorded answers
  to one request inside one second are both reality, and the later stands.
- **SIM-C13** — A fixture is of one account: `toFixture` refuses a recording in which any answer that names an account
  — `/snapshot`, `/deals`, `/live`, `/quote`, `/symbol`, `/recorder-events` (file names and lines) — names another than
  the first `/snapshot`, and refuses a 200 it cannot read rather than passing it as nobody's.
- Raw recordings go to `research/sim/recordings/<broker day>/` (git-ignored) and nowhere else, appended as they arrive.
  `--fixture` also writes the anonymised copy (SIM-C12) to `server/sim/fixtures/<broker day>.jsonl`.

## 8. The mechanical player (SIM-4)

A second book on the played day, traded by the SIM journal's player with no human input (the owner's rulings R1–R6 of
2026-11-01, D-881 …). Simulator controls like `/sim/clock` and `/sim/trade` — never the connector's contract.

- **SIM-P1 — its own book, the same fill rules.** Its own `Book`, login (the account's + 500 000) and tickets (500 000
  into the start's million), filled by the very `apply_bar` / `expire_until` of SIM-F1…F6. Nothing of it reaches
  `/live`, `/deals`, `/snapshot`, the recorder's files or the exec acks; `GET /sim/player/deals?from&to` serves its deals
  in `/deals`' shape, by the connector's own code (`replay-player`).
- **SIM-P2 — the journal moves it, never the clock.** `POST /sim/player {op: 'step', through}` applies the closed bars
  after its cursor up to `through`; nothing else moves it, so what the player did never depends on when the journal
  looked or at which speed. `traded()` counts it: the clock is not sent back once the player has traded.
- **SIM-P3 — never past T.** A step to a bar not closed at T, an order set up after T or at/before the cursor: 400.
  `GET /sim/player` (`started`, `cursor`, `first_ticket`, `account`) and its deals are checked by the look-ahead guard as
  every answer is (`look-ahead.ts`).
- **SIM-P4 — flat at 23:50.** A position still open at the first bar at/after 23:50 of its opening broker day is closed
  at that bar's open (bid for a BUY, bid + the bar's spread for a SELL), moved by the slippage against it, before the
  bar is applied; its deal says EXPERT (R4). The one exit rule of its own, on this book only.
- **SIM-P5 — limit orders, once.** `{op: 'place', id, side, price_scaled, sl_scaled, tp_scaled, lots_hundredths, setup,
  expiry}`: a BUY/SELL LIMIT, refused as a terminal would refuse it; the same id with the same figures is the same order.
