# Hamrah Executor (EA)

`HamrahExecutor` is the only part of the journal that can put an order into MetaTrader (HAMRAH_PLAN_EXECUTOR_SPEC,
EXEC-2). It does two things, and only on a request file the journal wrote after **your press** of «ارسال به متاتریدر»
on a saved `#plan`:

- it places **one pending order** for that plan — a buy or sell limit or stop, with its stop, target and expiry;
- it **removes its own pending orders** — on «لغو سفارش», on a plan closed, on a red day gate (E-6), at expiry, on KILL,
  or (1.02) when the Bid reaches the level you set in the send dialog — only while nothing of the order has filled.

It never sends a market order, never changes an order's prices, and never touches a position. After a fill the position
is yours alone. `shared/executor-guard.ts` reads its source in every `pnpm verify` and fails on any name that could do
more (rules X1–X3).

**It starts in DRY_RUN**: it checks every request with `OrderCheck`, places nothing, and answers `WOULD_PLACE` with what
it would have sent. LIVE is an input you change by hand, and only after V1–V6 below all PASS.

The recorder EA is separate and unchanged; keep it where it is.

## Install (once — you do this; a session never touches the terminal)

1. Copy the three files from this folder into the demo terminal's data folder
   (`%APPDATA%\MetaQuotes\Terminal\D0E8209F77C8CF37AD8BF550E51FF075\MQL5\` or the FeneFX terminal's own):
   - `HamrahExecutorCore.mqh` → `MQL5\Include\HamrahJournal\`
   - `HamrahExecutor.mq5` → `MQL5\Experts\HamrahJournal\`
   - `tests\ExecutorSelfTest.mq5` → `MQL5\Scripts\HamrahJournal\`
2. Open `HamrahExecutor.mq5` in MetaEditor and press **Compile**; do the same for `ExecutorSelfTest.mq5`.
   Expect **0 errors, 0 warnings** for each. **If either does not compile, stop and paste the errors.** No session can
   compile MQL5, so this is the first time this code meets the compiler.
3. Open **its own chart**: XAUUSD, M5. Use a different chart from the recorder's.
4. Drag **HamrahExecutor** onto that chart. On the **Common** tab, tick **Allow Algo Trading**. This EA needs it; the
   recorder keeps it off. Turn the toolbar's **Algo Trading** button on.
5. On the **Inputs** tab, check every input against the table below. Leave **Mode = DRY_RUN**.
6. The Experts tab prints
   `HamrahExecutor 1.02: started in DRY_RUN. Enabled = true, Magic = 26102201, MaxLots = 0.20, … Token set = yes. Algo trading allowed for this EA = true.`
   and then the chart symbol's time cancel, one of
   `HamrahExecutor 1.02: XAUUSD time cancel - by the broker at the order's own time - with MetaTrader closed too (SPECIFIED).`
   `HamrahExecutor 1.02: XAUUSD time cancel - by this EA at the order's time while MetaTrader is open; by the broker at the trading day's end (DAY).`
   `HamrahExecutor 1.02: XAUUSD time cancel - by this EA only, at the order's time - MetaTrader must stay open (GTC).`
7. Within 10 s, `heartbeat-<login>.txt` and `expiry-<login>.txt` appear in
   `%APPDATA%\MetaQuotes\Terminal\Common\Files\HamrahJournal\exec\`. Settings → «حساب» in the journal then shows the
   heartbeat line (mode DRY_RUN, version 1.02).

### Updating to 1.02 (UX-10C) — the journal first, then this EA

- **Release the journal first** (`scripts\release.ps1`), then update the EA. A journal before UX-10C beside EA 1.02 works
  as it did with 1.01; a UX-10C journal beside 1.01 sends the time, and refuses a price (the dialog says 1.02 is needed).
- **Never attach 1.01 over an order sent with a price.** 1.01 cannot read that order's request: it would watch neither
  its price nor its time (only the broker's own expiry, where the symbol has one, would still remove it). The plan card
  shows ✖ while such an order is live and the EA is older than 1.02. Cancel the order first, or let it end.
- Update with no executor order live: copy the three files as below, compile both (0 errors, 0 warnings), remove
  HamrahExecutor from its chart and attach it again, and check every input (`Token` = Settings → «حساب»'s, by its eye
  or copy icon). Then run the self-test: `ExecutorSelfTest: 36 cases, 0 failed.`

## Inputs

| Input | Default | What it does |
|---|---|---|
| `Mode` | `DRY_RUN` | `DRY_RUN` checks only. `LIVE` places the order. |
| `Enabled` | `true` | `false` refuses **every** request with `DISABLED`, cancels included. Your ruling of 2026-10-23: the spec as written. |
| `Magic` | `26102201` | Marks this EA's orders. Must differ from every other EA's. |
| `MaxLots` | `0.20` | A request above it is refused `LOTS_ABOVE_MAX`. `0` or less refuses all. Your ruling of 2026-10-23. |
| `MaxRiskPct` | `1.00` | The loss to the stop, as % of equity. Above it, the request is refused `RISK_ABOVE_MAX`. |
| `MaxPendings` | `2` | How many of its own pending orders may be live at once. |
| `Token` | *(empty)* | **The same token as in Settings → «حساب»** (stored in the journal's `data/secrets`; it is never in the DB, a backup or an export). Empty refuses every request `BAD_TOKEN`. Inputs are kept per chart, so the token lives in the terminal and in the journal's secrets, and nowhere else. |

## What it reads and writes — `Common\Files\HamrahJournal\exec\`

The formats are the journal's `shared/executor/protocol.ts` (the contract). Every file is `key=value` lines, the first
`v=1`, the last `end=1`.

| File | Who | What |
|---|---|---|
| `req-<login>-<id>.txt` | the journal writes | one request: `PLACE`, `CANCEL` (with `target=`) or `CANCEL_ALL` |
| `ack-<login>-<id>-<n>.txt` | this EA writes | one answer per change: `WOULD_PLACE`, `PLACED`, `REFUSED`, `REMOVED` (1.02: `cause=PRICE` when it removed the order for your level), `EXPIRED`, `FILLED` |
| `heartbeat-<login>.txt` | this EA rewrites, every 10 s | login, mode, enabled, magic, version, broker time |
| `expiry-<login>.txt` | this EA rewrites, every 10 s (1.02) | how each symbol's time cancel is kept — the chart's symbol first, then the Market Watch's, at most 64: `SPECIFIED`, `DAY` or `GTC`. Its own file, never in the heartbeat: an older journal reads a heartbeat key it does not know as no heartbeat |
| `executor-processed-<login>.txt` | this EA appends | every id it took — written **before** it acts, so no request is ever sent twice |
| `KILL` | **you** create it | stops everything — see below |
| `selftest\` | the self-test script | its fixtures and results; the EA never reads this folder |

How it works:

- **Order of requests.** It reads only its own login's requests, and handles them in the order of their `created_broker`.
- **A file still being written.** A file without `end=1` is not a file yet; it is read again a second later.
- **Answer files.** An answer is written beside the folder as `.tmp-…`, then moved into place, so the journal never
  reads half of one.
- **An answer that cannot be written** is kept and tried again every second, never dropped.
- **Removals.** A removed order is answered `REMOVED` on its **own** id. The cancel that asked for it is answered on
  the cancel's id.
- **A fill.** It is answered `FILLED` with the order ticket and the position it opened. That is the link «از پلن» uses.
- **A part fill.** It is answered `FILLED` at its first deal. The rest of the order stays one of the EA's pending
  orders, until its expiry, a `CANCEL_ALL` or KILL (D-718).
- **The EA stopped between taking a request and answering it.** On restart:
  - a `PLACE` is never sent again. It is answered `PLACED` if its own order is there; otherwise it is answered
    `REFUSED DUPLICATE_ID`;
  - a cancel is carried out again, because removing adds no risk.

## The checks it makes on every PLACE, in this order (refusal codes)

`BAD_FILE` · `BAD_TOKEN` · `WRONG_LOGIN` · `STALE` (written more than 30 s ago) · `DUPLICATE_ID` · `UNKNOWN_SYMBOL` ·
`NO_SL` · `NO_TP` · `SL_WRONG_SIDE` · `TP_WRONG_SIDE` · `TOO_CLOSE` · `LOTS_INVALID` · `LOTS_ABOVE_MAX` ·
`RISK_ABOVE_MAX` · `MAX_PENDINGS` · `EXPIRY_INVALID` · `DISABLED` · `SEND_FAILED`

- **Normalising.** Lots are rounded **down** to the symbol's step, and prices to its tick.
- **TOO_CLOSE.** The entry is within the stops or freeze level of the current Ask (for a buy) or Bid (for a sell). It
  is **never** turned into a market order.
- **Order type.**
  - Buy: an entry below Ask is a BUY_LIMIT; above Ask, a BUY_STOP.
  - Sell: an entry above Bid is a SELL_LIMIT; below Bid, a SELL_STOP.
- **Expiry — your time** (1.02 reads it from this terminal for this account; nothing is assumed per broker):
  - the symbol allows a specified expiry → the order carries it, and **the broker** removes it at your time, with
    MetaTrader and the journal closed (`SPECIFIED`);
  - otherwise, the symbol allows a day order → the order is a day order (`ORDER_TIME_DAY`): **this EA** removes it at
    your time while MetaTrader is open, and if it is closed **the broker** removes it at the trading day's end (`DAY`);
  - otherwise → GTC, and only this EA removes it, at your time (`GTC`).
  The Experts tab says which for every order it places, and the journal's dialog and plan card say it in one line.
  An order whose request cannot be read on a restart is removed at its own expiry, or at once (it fails toward removal).
- **The price cancel** (1.02, optional): `cancel_price` and `cancel_when` (GE: Bid at or above; LE: at or below), both
  or neither — one alone is `BAD_FILE`. Checked on every tick of this chart's symbol and once a second for every order;
  **an order of another symbol is checked once a second only, so a touch shorter than a second can be missed** — keep
  the EA on the chart of the symbol you send most. A Bid of 0, or a failed tick, never removes anything. Prices are
  compared as whole points at the symbol's digits. **Fill first:** an order with any part filled is never removed for
  its price, and a removal a fill reached first is answered `FILLED`. A hit is kept and the removal tried again every
  second until it goes; it is checked with `Enabled = false` and with KILL too, as expiry is. Answered `REMOVED`
  `cause=PRICE`, at the order's own end time.
- **SEND_FAILED.** The trade server refused the order. Every retcode is printed in the Experts tab. A passing failure
  (requote, price changed, timeout, connection, too many requests) is tried at most twice more. If the price has moved
  so that a retry would be another order type, it is refused instead of sent as that type.

A cancel is checked for `BAD_FILE`, `BAD_TOKEN`, `WRONG_LOGIN`, `STALE` and `DISABLED`, then carried out. It removes only
orders that have **this magic and** an `H#<id>` comment this EA wrote. Anything else in the terminal is never touched.

## KILL — stop it at once

Create an empty file named `KILL` (no extension) in `Common\Files\HamrahJournal\exec\`. Within a second:

- every pending order of this EA is removed, each answered `REMOVED`;
- every new request is refused `DISABLED`;
- the heartbeat says `enabled=0`, and the journal's send gate S8 shows ✖.

Delete `KILL` to let it work again. You can also remove the EA from its chart, or turn the toolbar's Algo Trading off.
Neither of those removes an order already placed.

## The self-test — before V1

Run this with the market open (the order checks need a live price), on the demo:

1. Drag **ExecutorSelfTest** (Navigator → Scripts → HamrahJournal) onto the XAUUSD chart. It places nothing.
2. The Experts tab prints one line per case, then `ExecutorSelfTest: 36 cases, 0 failed.` (1.00 and 1.01: 23 cases —
   1.02 adds the price cancel's request and answer, and nine cases of its Bid check).
3. Copy the folder `Common\Files\HamrahJournal\exec\selftest\` into the journal as `executor\tests\selftest-output\`.
   From then on, `pnpm verify` reads it (`shared/executor/selftest-output.integration.test.ts`). Every answer must
   parse as the journal reads answers, and every request must be accepted or refused by both sides alike.

**Any `FAIL`: paste the line.** `SEND_FAILED` has no case, because no fixture can make the trade server refuse a checked
order on purpose. A `WOULD_PLACE` case that fails with `SEND_FAILED` and a retcode usually means the market was closed.

## V-checks (demo 96440, in this order; record each PASS or FAIL in the queue)

- **V1 — DRY_RUN, a valid limit.** In the journal, turn on «اجرای پلن از ژورنال» for 96440. Save a `#plan` with an
  entry a few dollars away from the price, then press «ارسال به متاتریدر» and confirm.
  - **Expected:** `ack-96440-<id>-1.txt` with `status=WOULD_PLACE`, its type, and the normalised price, sl, tp and lots.
  - **Expected:** the Experts tab prints `<id> WOULD_PLACE`.
  - **Expected:** the plan card shows the answer, and **nothing appears in MT5's Trade tab**.
- **V2 — DRY_RUN refusals.** Each answer must be `status=REFUSED` with this `reason=`:
  - an entry within a few points of the price → `TOO_CLOSE`;
  - a plan of 0.21 lots or more (above MaxLots 0.20) → `LOTS_ABOVE_MAX`;
  - **STALE:** remove the EA from its chart, and within 20 s press send. The journal still sees the last heartbeat for
    30 s. Wait 40 s, then attach the EA again → `STALE`.
- **V3 — LIVE, 0.01 lots.** Set Mode = LIVE (remove the EA and attach it again with the new input), then send a 0.01-lot
  plan.
  - **Expected:** the order in MT5 with its SL, TP and expiry, and the comment `H#<id>`.
  - **Expected:** `ack-…-1` `status=PLACED` with `order=<ticket>`.
  - Press «لغو سفارش». **Expected:** the order is gone, and the plan says it was cancelled.
- **V4 — LIVE, the fill.** Send a 0.01 limit close to the price and let it fill.
  - **Expected:** `status=FILLED` with `order=` and `position=`, and the `#trade` card shows «از پلن».
  - Open a manual 0.01 trade. **Expected:** its card shows «دستی».
  - Close both by hand. The EA never closes anything.
- **V5 — a gate removes it.** With a live pending order, log a GREEDY mood.
  - **Expected:** R29 turns red, the journal writes `CANCEL_ALL reason=GATE_R29`, and the order is removed.
  - **Expected:** the plan says «لغو شد: قانون Q1».
- **V6 — KILL.** With a live pending order, create `exec\KILL`.
  - **Expected:** the order is removed; a new send is refused `DISABLED`; the heartbeat has `enabled=0`.
  - Delete `KILL` afterwards.

**Only after all six PASS** may Mode be set to LIVE for real-size plans, and FeneFX must first have confirmed that an
order-placing EA is allowed on 96440 (spec E-7). Any failure comes back as a ruling; nothing is worked around.

## Verification log

**2026-11-18 — owner, Alpari demo (MT5 login 53270668), EA 1.02.**

- **Self-test:** `36 cases, 0 failed` (10:08 broker). Output committed in `executor/tests/selftest-output/`, replacing the
  1.00 run of 2026-10-23 (still in git history); `shared/executor/selftest-output.integration.test.ts` reads all 36, and
  `server/sim/replay-ea-rules.integration.test.ts` holds the simulator to the first 23, byte for byte.

**2026-10-23 — owner, demo FeneFX Trial 96440 (MT5 login 53196379), Mode = DRY_RUN, EA on XAUUSD M1, Token set.**

- **Compile:** 0 errors (the core moved to `MQL5\Include\HamrahJournal\`).
- **Self-test:** `23 cases, 0 failed` (15:29 broker). Output committed in `executor/tests/selftest-output/`;
  `shared/executor/selftest-output.integration.test.ts` reads it in `pnpm verify`.
- **V1 — PASS.** `kpp7hnp5 WOULD_PLACE` in Experts; the card said «آزمایشی: گذاشته می‌شود — چیزی در متاتریدر نیست»;
  the Trade tab stayed empty.
- **V2-a (`TOO_CLOSE`) — N/A live.** The broker's Stops level is 0 for XAUUSD and the price moves faster than the send;
  covered by the self-test case `too-close` (PASS).
- **V2-b (`LOTS_ABOVE_MAX`) — PASS.** `xti1hvoj REFUSED LOTS_ABOVE_MAX` (0.21 lots).
- **V2-c (`STALE`) — PASS.** Refused on the journal side, on the card; no Experts line by design (the EA was detached).
- **V3–V6 — NOT RUN.** Blocked until FeneFX confirms an order-placing EA is allowed on 96440 (spec E-7).
  Mode stays DRY_RUN.
