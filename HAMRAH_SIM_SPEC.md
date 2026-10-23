# HAMRAH SIM — the replay connector's contract (SIM-0, 2026-10-23)

The design is `C:\Forex Trading\HAMRAH_SIMULATOR_FEASIBILITY.md`; its §3 is binding. This file freezes what SIM-1 builds
against: **the replay connector is the real connector, endpoint by endpoint, plus one rule — nothing after the simulated
clock.** The journal is not changed to run in SIM; it is started a second time, pointed at the replay.

The contract is proved, not described: `server/sim/replay-contract.test.ts` replays a recording of the real connector
(`server/sim/fixtures/`) against the replay under test. SIM-0 points it at a test-only stub
(`server/test-support/replay-stub.ts`); SIM-1 points the same test at the Python replay connector. Rules are numbered;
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
  | `now()` | `T` |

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
- **Open for SIM-1:** the bar forming at `T` has an intra-minute high and low an M1 file cannot give. SIM-1 decides
  between serving it from the previous close only and not serving it until it closes, and records the choice here.

## 4. The fake recorder (SIM-1)

The same files, names and columns the real recorder and executor write under `Common\Files\HamrahJournal\`, written from
simulated state into the SIM data root's own folder (`HAMRAH_EXEC_FOLDER` and the recorder folder of the SIM instance —
never the real Common folder):

- **SIM-R1** `events-<login>-<YYYYMMDD>.csv` — `#hamrah-events v1`, `v1,<KIND>,<broker_time_msc>,<login>,<position>,<deal>,<symbol>,<sl>,<tp>`.
- **SIM-R2** `calendar-<login>.csv` — `#hamrah-calendar v2,…`, lines `v1,…,end`, `#end,<count>` (`shared/news/calendar.ts`).
- **SIM-R3** `notify-reader-<login>.csv` / `notify-sent-<login>.csv` — so the journal sees a recorder present; the SIM
  instance never sends to Telegram or the phone: its folder is not the real recorder's (SIM-D6), so nothing it queues
  reaches the real recorder, and the SIM instance starts with its Telegram transport off.
- **SIM-R4** `exec\ack-<login>-<id>-<n>.txt` and `exec\heartbeat-<login>.txt` — exactly the protocol of
  `shared/executor/protocol.ts` (D-704: `end=1` last, CANCEL `target=`, FILLED `position=`, tickets as digits, requests
  handled in `created_broker` order). SIM-2 writes them.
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

## 6. Fill rules (SIM-2)

- **SIM-F1** — Bar-based: fills are judged on M1 bars; there are no ticks.
- **SIM-F2** — Bid is the bar's price; ask = bid + the file's spread for that bar. A BUY fills on ask, a SELL on bid.
- **SIM-F3** — A pending order fills when a bar's range crosses its price (BUY_LIMIT: ask low ≤ price; BUY_STOP: ask
  high ≥ price; the SELL pair mirrors on bid), at its price plus slippage (SIM-F6); never converted to market.
- **SIM-F4** — SL and TP by first touch; when both fall inside one bar, **SL first**.
- **SIM-F5** — Expiry honoured: an order not filled by `expires_broker` is removed and acked `EXPIRED`.
- **SIM-F6** — Slippage is a setting (points, default 0), applied against the trader, and reported with every SIM result
  and export, as the backtests report theirs.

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
