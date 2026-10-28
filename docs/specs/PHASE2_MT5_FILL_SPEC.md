# Phase 2 — MetaTrader 5 fill

**Status:** APPROVED, DEFERRED. **Trigger:** days 10–11 closed, plus one week of real journal use.
**Companion to:** `PHASE2_PLAN_CARD_SPEC.md` · **Owner:** Hamidreza Hashemi · **Written:** 2026-09-12

---

## 1. What this is, in one sentence

A button on a card form that looks up a trade in MetaTrader 5 by its ticket number and **fills the
form's fields**, which the human then reviews and saves.

**It is a fill, not a sync.** The manual path is untouched and remains primary. Nothing is written to
the database by the connector; it populates inputs, and the save is the same save it has always been.
The trader stays the author of his journal — the terminal is only a faster way to type.

That distinction is the whole design, and every rule below follows from it.

---

## 2. One correction to where it lands, and why

The request said the fill should land on `#analysis`. **A ticket number does not exist until after
the trade is over**, so what it returns is execution data — symbol, volume, fill price, stops,
times, profit. That is not what an analysis card holds, and it is emphatically not what a `#plan`
card holds.

Filling a plan from a completed trade would be back-filling a pre-trade commitment with what
actually happened. The risk and R:R warnings in `PHASE2_PLAN_CARD_SPEC.md` would then always pass,
because they would be measuring the executed trade against itself. That is the pre-registration
discipline the owner's own TEDP specs are built on, and breaking it here would quietly make the
feature he asked for first — the risk warning — incapable of ever firing.

So:

| Card | Fill? | What it takes from the ticket |
|---|---|---|
| `#plan` | **No — hand-written only** | a plan is a commitment made before the fact |
| `#trade` | **Yes** | symbol, direction, volume, entry price, SL, TP, open/close time |
| `#result` | **Yes — highest value** | profit, loss, commission, swap |
| `#analysis`, `#note` | No | no execution data belongs there |

`#result` is where this pays for itself. Profit and loss are the only numbers in the app that move
the balance, and hand-typing them is exactly where a digit gets dropped.

Once both a plan and its trade exist for the same setup, the comparison between them becomes
available — but reading that comparison back is a **later phase with its own trigger**, not this one.

---

## 3. Don't write the connector — port it

`C:\Forex Trading\hamrah\connector\src\hamrah_connector\` already contains a working MT5 connector:
`mt5_client.py`, `normalize.py`, `broker_time.py`, `credentials.py`, `server.py`, `window.py`, with a
pytest suite. It was built and reviewed across HAMRAH's M1.

It is a Python sidecar exposing a small local HTTP API, which is the right shape here too — the Node
server cannot talk to MT5, and the `MetaTrader5` package is Windows-and-Python only.

Port it rather than rewrite it. `broker_time.py` in particular solves a problem that would otherwise
be met fresh and got wrong — see §5.

> **What "port it" does not cover — recorded 2026-09-17 (day 15b).** The connector calls
> `account_info`, `symbol_info` (for `digits` only), `history_deals_get` and `history_orders_get`, and
> its test fake (`tests/conftest.py` `_fake_mt5`) mocks exactly those. **It never calls `orders_get` or
> `positions_get`.** So §14's first item, the `#plan` fill, has nothing to port: its read path, its
> normalisation of live orders and positions, and its mocks are **new code**. The same goes for the
> `symbol_info` fields in §6.1. **This phase's estimate was made assuming everything was a port**,
> so re-estimate those two items before scheduling them.

> **Ported on 2026-09-17 (day 16) — what, and what not** (D-238–D-240). The connector is a copy in `connector/`
> (package `hamrah_journal_connector`), not a dependency on `../hamrah`. Ported: the loopback GET-only server, the
> fake-module test approach, the `Decimal(repr(x))` exact refusal. **Deliberately not ported:** HAMRAH's demo gate
> (the journal's rule is read-only, not demo-only; the terminal's account type is shown instead) and its stored
> credentials (`initialize()` takes no arguments and attaches to the running terminal; it is never called unless a
> terminal is already running). New: `orders_get`, `positions_get`, `terminal_info`, and their normalisation into
> the journal's integers. Not yet ported: `broker_time.py`, `window.py`, the history calls.

---

## 4. Non-negotiable: read-only, forever

The connector may call **only** read functions: `symbol_info`, `history_deals_get`,
`history_orders_get`, `positions_get`, `account_info`.

It may never call `order_send`, `order_check`, `order_calc_*` for submission, or anything that
modifies a position. This is the advisory-only rule — its one home is `SPEC.md` §2 — and TEDP's
first non-negotiable, in a repo that has not needed them until now.

> *Corrected 2026-09-17 (D-228).* This first said "`CLAUDE.md`'s advisory-only rule"; `CLAUDE.md` has no
> such rule. **The guard below does not exist yet** — there is no connector in this repo to scan. It
> has been cited as an existing safety net, and it is not one.

**Build order — ruled 2026-09-17 (D-234): the guard is the first thing this phase builds, before any
connector code is ported or written.** A guard written after the code it guards is written against
what that code already does. A guard written first is written against the rule. It starts green on an
empty connector folder, is proven red against a deliberate `order_send`, and every connector commit
after that lands under it. Amendment 1's second assertion (the plan-fill path calls only `orders_get`
and `positions_get`) is written at the same time, before the plan fill.

> **Built 2026-09-17 (day 16), first, before any connector code** — `shared/read-only-connector.test.ts`, rules in
> `shared/connector-guard.ts` (D-236, D-237). The allow-list is `initialize`, `shutdown`, `terminal_info`,
> `account_info`, `last_error`, `orders_get`, `positions_get`, `symbol_info`: **narrower than the list above**, which
> names the history calls; those are added with the `#trade` fill, by ruling. Two limits, stated so nobody reads the
> guard as stronger than it is:
> - **It is a token scan, weaker than a syntax-tree walk.** It cannot follow a value through a variable; it refuses
>   every runtime name resolver it knows of instead. The escalation, if it proves insufficient, is a pytest `ast`
>   walk outside `verify`.
> - **It allows calls, not fields.** `symbol_info` returns every field; reading only `digits` from it is a
>   discipline of `mt5_client.py`, not an enforcement.

**Enforce it mechanically**: a guard test scans the connector source for the order-placing surface
and fails on a hit. The existing guard-test pattern already covers money floats and kind literals;
this is the third of the same kind.

---

## 5. The broker clock — this is the fourth instance of a known defect class

**MT5 deal timestamps are in broker server time, not UTC.** Alpari's server is not Tehran and not
UTC. Treating a deal stamp as UTC, or as local, puts the trade on the wrong journal day.

That is the same defect that has already been got wrong three times in this project and carries a
standing ⚠ banner above `ARCHITECTURE.md` §6: `day` and `occurred_at` are independent, and neither is
derived from the other. A fill is a new way to get it wrong, arriving from outside.

Rules:

- The broker offset is **measured, never configured**. HAMRAH's M2-T0 commit
  (`broker-clock deal stamps converted to true UTC, raw kept verbatim`) is the reference.

> **Correction, 2026-09-17 (day 16) — the reference commits the defect this section warns about.** M2-T0 does not
> measure the offset: `broker_time.py` hardcodes `BROKER_TZ_NAME = "Europe/Athens"` and derives the offset from
> that zone's rules. That is **configured**, not measured. It was cited here as the model of the right behaviour,
> in the one section that exists to warn about this defect class — so a reader following the citation would
> port the defect on the section's own authority (`CLAIMS_AUDIT.md` instance 9). What M2-T0 does get right, and
> still ports: the raw broker stamp kept verbatim beside the converted one, and filtering on the converted
> instant. **Open, for the `#trade` fill session — do not choose before then:** how is the offset actually
> measured? Candidates: a deal's broker stamp against a known reference instant; the terminal's time against
> the system clock (e.g. a fresh tick's time against `now`); something else. Each has its own failure (no
> recent deal; a stale tick on a closed market; clock drift), and the choice is that session's first decision.
- The converted instant goes to `occurred_at`, with its true offset.
- **`day` is still chosen by the human**, from the tab he is on. A fill never moves a card between
  days. It offers; he decides.
- The raw broker stamp is stored verbatim alongside the converted one, so a later bug in the
  conversion is recoverable rather than silently baked in.

---

## 6. Money and prices at the boundary

MT5 returns **floats**. The codebase does not have floats in it.

The connector is a new place where one can enter, and the `_minor` guard test does not currently look
at Python. So:

- Conversion to integer minor units happens **once, at the connector boundary**, and is unit-tested at
  rounding boundaries the same way `parseMoneyToMinor` is.
- Prices convert to the instrument-scaled integers of `PHASE2_PLAN_CARD_SPEC.md` §3.
- Instrument metadata comes from `symbol_info` and **replaces the one seeded row** (XAUUSD, migration
  0002), whose `value_source` is `SEEDED`. This is the owner's own TEDP rule: *point and tick values
  come from `SYMBOL_TRADE_TICK_VALUE`; never hardcode a pip value.* The seeded row was always a
  placeholder for this. *(Corrected 2026-09-17: this said "the three hand-seeded rows"; 0002 seeds one.)*

### 6.1 What the conversion actually needs — unverified against a live terminal

**HAMRAH's connector reads only `digits` from `symbol_info`** (`mt5_client.py` `_symbol_digits`, to
format prices). It reads no tick value, tick size, volume step or volume minimum. Apart from
`price_scale`, this table is new code, not a port.

`instruments` does not store a tick value. `value_per_unit_minor` is minor units per **1.00 price
unit** per 1.00 lot (`shared/risk.ts`, migration 0002), so the tick value has to be divided by the
tick **size** — and `point` is not the tick size on every symbol. What the fill needs:

| `instruments` column | from `symbol_info` | conversion |
|---|---|---|
| `price_scale` | `digits` | `10 ^ digits` |
| `value_per_unit_minor` | `trade_tick_value`, `trade_tick_size` | `trade_tick_value ÷ trade_tick_size × 100`, converted to an integer once, at the boundary |
| `lot_step` | `volume_step` | `× 100`; **refuse** a step that is not a whole hundredth of a lot |
| `min_lot` | `volume_min` | `× 100`; the same refusal |
| — (cross-check) | `trade_contract_size` | for XAUUSD, 100 oz: a mismatch against the value above is a reason to stop, not to pick one |

Worked against today's seeded row, **if** Alpari reports gold as tick size 0.01 and tick value 1.00
USD: `1.00 ÷ 0.01 × 100 = 10000`, which is the seeded `value_per_unit_minor`. That "if" has not been
checked.

**SETTLED 2026-10-06 (day 19, day 20), and settled AGAINST the worked example above.** The "if" was
wrong: Alpari reports gold at tick size 0.01 and tick value **0.1**, not 1.00, so the tick pair derives
**1000** where `trade_contract_size` derives **10000**. Two derivations of one quantity, disagreeing by
exactly 10×, on the only symbol he trades.

So the line in the table above — *"a mismatch against the value above is a reason to stop, not to pick
one"* — stopped being a hypothetical and was honoured: `shared/instrument-spec.ts` refuses with
`contract-size-disagrees` and the connector sends both figures rather than choosing (D-259).

**A real fill then settled which one is right, and it is the contract size.** Position `385735537` on
login `53196379`: 0.01 lot, 4146.74 → 4152.00, profit **$5.26** — exactly what 10000 predicts, and ten
times what the tick value predicts. The seeded `value_per_unit_minor` was right all along, and the row
can now say so: `value_source = 'MANUAL'` with the fill stored beside it (D-270, D-271). **The refusal
stays**, because the broker still reports two numbers.

Which means the first row of that table — `value_per_unit_minor` from `trade_tick_value ÷
trade_tick_size × 100` — **is not a conversion this journal may perform on this broker**. It is
computed, sent and compared; it is never adopted.

Still unverified, and still worth settling before any column is written from the terminal: whether
`trade_tick_value` is constant for a symbol (on a cross pair it moves with the exchange rate). What is
now known is narrower and firmer: on XAUUSD, `trade_tick_value_profit` and `_loss` are equal, both read
`0.1`, and both are wrong.
- Extend the money guard test to the connector, in whatever form Python allows.

---

## 7. A ticket may be filled into exactly one card

Without this, filling the same deal into two Result cards double-counts it and the balance is wrong
with nothing to show for it — a silent corruption of the one number the app exists to keep.

```sql
ALTER TABLE cards ADD COLUMN mt5_ticket TEXT;             -- 'ORDER:<n>' | 'POSITION:<n>' | 'DEAL:<n>'; NULL when hand-written (§7.2)
ALTER TABLE cards ADD COLUMN mt5_raw    TEXT;             -- verbatim payload, NULL when hand-written
CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, kind, mt5_ticket)  -- per kind: §7.2
  WHERE mt5_ticket IS NOT NULL                             -- partial: hand-written cards are exempt
    AND deleted_at IS NULL;                                -- and so are deleted ones (§7.1)
```

The UI must say so plainly when the index refuses: *"Deal 375371967 is already on a #result in this
account"* — with a link to it, not a constraint error.

### 7.1 Uniqueness holds among cards that are not deleted — ruled 2026-09-17 (D-229)

This section was written before 14e. Since 14e, a deleted card **stays in the table** with its
columns intact (migration 0007, D-218). Under the first index above, a deleted card would keep its
ticket forever. **He deletes a card by mistake, and the deal it came from can never be recorded
again**, and the refusal would point at a card he cannot see.

**Ruling: a deleted card is not in the journal, so its ticket is free.** Every other query already
treats deleted cards this way (14e), and the index is the same question. Hence the `deleted_at IS NULL`
term. The balance is unaffected either way, because a deleted `#result` is not counted
(`listBalanceAffectingCards` reads live cards only).

**The consequence, which is new behaviour in 14e's restore path** (`restoreCard`,
`server/repository/deleted-cards.ts`): if the deleted card's ticket has
since been filled into a live card **of the same kind** in the same account (§7.2), **restoring the
deleted card is refused, and the refusal names the reason and the live card**, e.g. *"Deal 375371967
is now on another #result"*, with a link. Restoring it anyway would put one execution on two live
cards of one kind, which is exactly the double-count this section exists to prevent. The index would refuse the `UPDATE` in any case. The
application checks first so that the refusal is a sentence and not a constraint error. **This lands
with the fill, not before**: until `mt5_ticket` exists there is nothing for restore to collide on.

**Restoring a whole backup** (`restoreStoredBackup`, `server/backup/restore.ts`) re-inserts every card
inside one transaction, so the index holds there too. A backup with two live cards on one ticket fails
the insert, the transaction rolls back, and the existing `catch` removes only the files it copied, so
the journal is left as it was. **That safety comes from the general restore-failure path, not from
anything written for tickets.** An edit to that path must keep it, and the fill's tests should include
this case (D-229).

### 7.2 The stored ticket carries its namespace — ruled 2026-09-17 (D-233)

**The question:** in MT5 a position's identifier is normally the ticket of the order that opened it.
So a `#plan` filled from an order and a `#trade` filled from that position could store the same bare
number, and collide under one `(account_id, mt5_ticket)`. (The MT5 numbering is unverified against a
live terminal. The ruling below does not depend on it.)

**Ruling: the stored value names what it identifies — `ORDER:<n>`, `POSITION:<n>` or `DEAL:<n>` —
and the column is `TEXT`.** A bare number whose meaning depends on which kind of card holds it is one
column with two meanings, and this project refuses that everywhere else. With the prefix, an order, a
position and a deal that share a number are three different values.

- The prefix is written **once, at the connector boundary**, from the MT5 function the value came
  from: `orders_get` → `ORDER`, `positions_get` → `POSITION`, `history_deals_get` → `DEAL`. It is
  never inferred from the card's kind.
- **Deals get their own prefix** (owner's ruling, 2026-09-17). A deal is its own object with its own
  ticket. `#trade` fills from the **opening** deal and `#result` from the **closing** one, and those
  are two different deals. Storing the closed position on a `#result` instead would bring back the
  collision the prefix removed.
- The column gets a CHECK that refuses anything else: a bare number, an unknown prefix, or a non-digit
  after the colon. `ADD COLUMN` can carry it (D-227). Its exact expression is written, and proven red,
  when the migration is.
- The UI shows the number with its word, e.g. *"Order 375371967 is already on a #plan in this
  account"*.

### 7.3 Uniqueness is per kind — and why, so it is not "simplified" back (owner's ruling, 2026-09-17)

**Rule: the index is `(account_id, kind, mt5_ticket)`. One ticket may be held by at most one live card
of each kind.**

**Why, which matters more than the mechanism.** This section exists to stop **one execution being
counted twice**. A `#plan`, a `#trade` and a `#result` about one position are **three records of one
thing, not three counts of it**.
- A plan counts nothing. It has `affectsBalance: false`, and it records intent, not outcome.
- The plan/trade symmetry in this project (`POSITION_COLUMNS`) exists precisely because both kinds
  describe the same position. A `#plan` filled from an open position and the `#trade` recorded from
  it may therefore both hold `POSITION:<n>`, and they should.

**Double-counting means two cards *of the same kind* holding one ticket**, and that is what the index
refuses.

**Do not reduce this to `(account_id, mt5_ticket)`.** That index looks simpler and is wrong: it would
refuse the plan/trade pair above, which is the pairing the project was built to record. `kind` is in
the index because of what counting means, not to give the number a meaning. The prefix already does
that. `kind` never changes after creation (`NEVER_UPDATED` in `server/repository/cards.ts`), so the
index key is stable.

**What that allows, stated so it is not mistaken for a hole:**
- **One position:** at most one live `#plan` under its `POSITION:` or `ORDER:` ticket.
- **One opening deal:** at most one live `#trade`.
- **One closing deal:** at most one live `#result`.
- **A partial close:** a position closed in two parts has two closing deals, so it may have two
  `#result` cards, one per `DEAL:` ticket. That is two executions, each counted once. A single
  `#result` would have to add up two amounts made at different times and prices, which erases the
  fact that they were separate. That is the display-versus-record defect (`ADDENDUM_display_vs_record.md`),
  with money in it.

**This rule and the day tally depend on each other.** Two results per trade is now legitimate, so
14f's tally (`dayTally`, `shared/day-tally.ts`, D-221) shows *"1 trade · 2 results"* on every partial
close. The tally was built as a **neutral statement, never an error**, for a different reason
(overnight positions), and that choice is what stops every partial close from raising a false alarm.
**Anyone who later turns the tally into an error, or into a check that trades equal results, breaks
this rule.** That includes §13.3's error for this phase, which must only ever say *"this position is
closed in MetaTrader and has no result"*. It must never fire because the results outnumber the trades.

A card whose fields were filled from a ticket and then hand-edited stays filled-from-ticket; the
edit is the human's and is not overwritten by a later fill.

---

## 8. The registry, again

Which kinds can be filled is a property of the kind, declared once:

```ts
readonly canFillFromMt5: boolean
```

`#trade` and `#result` true; `#plan`, `#analysis`, `#note` false. The button renders off this flag.
No `switch (kind)` anywhere, per rule 7 — this is the third field of exactly this shape after
`hasImages` and `affectsBalance`, and the pattern is now well established.

---

## 9. The connector is optional, always

MetaTrader closed, terminal not logged in, wrong account selected, Python sidecar not running — all
of these are **normal states, not errors.**

- The app must be fully usable with no connector present. `SPEC.md` §1's "one user, one machine, no
  network" is unchanged; this adds a local sidecar, not a dependency.
- The button degrades to a clear message — *"MetaTrader isn't reachable"* — and the fields stay
  editable. It never blocks a save.
- No test in `pnpm verify` may require a running terminal. The connector's own tests mock the MT5
  surface, as HAMRAH's already do.

---

## 10. Scope fence for this phase

**In:** the ported read-only connector, the ticket lookup, the fill button on `#trade` and `#result`,
the ticket uniqueness rule, instrument metadata from `symbol_info`, raw payload retention.

**Out, and still out:** any order path · automatic ingestion of trades without the button · background
polling or sync · reconciling what MT5 holds against what the journal holds · any statistic across
cards · plan-versus-trade comparison (a later phase, its own trigger).

The line to hold: **the human presses the button, reviews what appeared, and saves.** The moment
anything is written without that press, this has stopped being a journal and become the other
project, and that is a decision to make deliberately rather than to arrive at.

---

# Amendment 1 — the `#plan` card CAN be filled, from a live order. 2026-09-13

## 11. Correcting §2

§2 said: *"A ticket number does not exist until after the trade is over"*, and therefore forbade
filling `#plan` at all.

**That is true of deals and false of orders.** A pending order that has been placed and has not
filled has a ticket **right now**, and `orders_get()` returns it with `price_open`, `sl`, `tp`,
`volume_initial` and its type (`BUY_LIMIT`, `SELL_STOP`, …). Those are precisely the intended
numbers a `#plan` card holds.

The reasoning behind the prohibition still stands — it was just aimed at the wrong object. What must
never happen is a plan filled from a **known outcome**. So the rule is narrowed, not removed:

| MT5 source | Fill a `#plan`? | Why |
|---|---|---|
| **Pending order** — `orders_get()` | **Yes.** The ideal case | placed, unfilled, outcome unknown. The numbers are purely intended, and the warnings fire on the real order sitting in the market rather than on something typed into a form |
| **Open position** — `positions_get()` | **Yes** | entry is now actual, but SL, TP and volume are still the live commitment and the outcome is still unknown, so a warning still measures a decision. Without this the feature is useless for market entries, which is how he often enters |
| **Closed deal** — `history_deals_get()` | **No — never** | the outcome is known. Filling a plan from it is writing history as prophecy, and every warning would pass by construction |

`history_orders_get()` is likewise off-limits for the plan fill: a historical order is a finished one.

### Record where it came from

**The column already exists; this phase adds no DDL for it.** Migration 0002 created `plan_source`
and 0003 carried it over, with a CHECK stricter than the one first written here:

```sql
-- server/db/migrations/0003_price_needs_its_instrument.sql
CHECK ( plan_source IS NULL
     OR (kind = 'PLAN' AND plan_source IN ('PENDING_ORDER','OPEN_POSITION')) )
```

Verified 2026-09-17 on SQLite 3.53.4 (day 15): the CHECK refuses a non-null `plan_source` on any
other kind, on insert and on update, and refuses any value outside the two. The existing tests
are `server/repository/acceptance.integration.test.ts` (*"rejects a row where plan_source belongs
to a plan…"*) and `server/db/plan-room.integration.test.ts`.

> **Correction, 2026-09-17.** This section first gave
> `ALTER TABLE cards ADD COLUMN plan_source TEXT; CHECK (plan_source IS NULL OR kind = 'PLAN')`.
> That was written without reading the schema: the `ALTER` fails with
> `duplicate column name: plan_source`, the bare `CHECK` line is a syntax error, and a migration
> containing either would have rolled back and stopped the server starting. `CLAIMS_AUDIT.md`
> records it.

What is left to build is the write path: `plan_source` is in no kind's payload schema yet
(`shared/card-kinds/plan.test.ts`, *"does not declare plan_source"*), so the plan fill gives it to
`#plan`'s schema. D-142 notes that the fill will write it through a partial patch.

`NULL` means hand-written. Without this column a later review cannot tell an intention he typed from
one the terminal supplied, and those are different evidence about his discipline.

### Enforcement

The read-only guard of §4 gains a second assertion: **the plan-fill path may call only `orders_get`
and `positions_get`.** If `history_deals_get` or `history_orders_get` appears on that path, the guard
test fails. The trade and result fills keep the history calls — they are about what happened, which
is their job.

## 12. Still out, and worth naming because it now looks close

Reconciling the open-plans list against what MT5 actually holds — *"this plan's order is no longer in
the terminal"* — is **not** in scope. It is a background comparison between two systems, which is the
line §10 draws. The button stays the only thing that moves data.

If it turns out to be wanted, it is wanted after a month of use, with evidence, like everything else.

---

# Amendment 2 — the flow this phase is actually for. 2026-09-16

§1 to §12 were written before anyone had watched the owner work. He has now journalled real trades
for several days, and described the order he does things in. **This amendment records that flow and
says what it changes**, because a spec written against an imagined workflow is the same defect as a
document asserting what nothing verifies.

## 13. The observed flow

| | where | what |
|---|---|---|
| 1 | TradingView | analysis, drawing levels |
| 2 | **Hamrah** | `#analysis` card |
| 3 | TradingView | find the entry |
| 4 | **MetaTrader** | place the order |
| 5 | **Hamrah** | `#plan` for the order now sitting in MT5 |
| 6 | **Hamrah** | when it fills, "record trade" from the `#plan` |
| 7 | **Hamrah** | after the close, a `#result` for each `#trade` |
| 8 | **Hamrah** | a button on the month page to check the day against MT5 |

### 13.1 The plan is written AFTER the order is placed

§2 and `PHASE2_PLAN_CARD_SPEC.md` describe a `#plan` as *"the commitment, before the fact"*. In
practice the order goes into MetaTrader first, and the card is written afterwards — because that is
where speed matters and the market does not wait for a form.

**This does not make the card retrospective, and Amendment 1 already saw why**: a pending order can
still be cancelled, and an open position can still be closed. A warning fires on a decision that can
still change.

**But it puts a clock on it.** The window in which a risk or R:R warning can still alter what he does
is the window between placing the order and it filling. So:

> **The `#plan` fill is not a convenience. It is the item that makes the warnings arrive in time to
> matter.** It is the highest-value thing in this phase, above the trade and result fills.

Amendment 1's §11 already permits it, from `orders_get` and `positions_get`. This is the reason it
should be built first.

### 13.1.1 Until it is built, that order is BACKWARDS — and nothing in the repo said so

> **Dated 2026-09-17 (day 16): this section describes the app BEFORE the MetaTrader phase, not the phase's
> goal.** Its premise that the numbers originate in the app was corrected by the owner; the target flow is §15
> (Amendment 3). Read this as the interim workflow until the `#plan` fill ships.

**Correction, 2026-09-16.** §13.1 records the observed flow without saying the one thing that matters
most about it: **with the app as it stands today, writing the `#plan` after the order fights the
tool.** Nothing in `SPEC.md`, `PHASE2_PLAN_CARD_SPEC.md` or this file says so.

Three reasons, all true right now:

1. **The volume calculator is in the app.** Give it entry, stop and risk percentage and it returns the
   size. Place the order first and the size has to be guessed in MetaTrader, then justified in the
   card afterwards.
2. **The warnings only change anything before the order exists.** *"2% risk, your ceiling is 1%"* alters
   a decision while there is still a decision. After the order is placed it is a note about a thing
   already done — technically still cancellable, practically not what happens.
3. **It is less typing, not more.** Plan-first: type the numbers once in Hamrah, paste four times into
   MetaTrader. Order-first: type them in MetaTrader, then **type them again** in Hamrah. 14b's copy
   icons were built for the first direction.

> **So, until the `#plan` fill ships:**
> **TradingView → `#analysis` → `#plan` (calculator and warnings) → MetaTrader (four pastes) →
> `#trade` → `#result`.**

**What this phase changes is the direction of that arrow.** Once the plan fills itself from
`orders_get` / `positions_get`, order-first costs nothing: nothing is typed twice, and the warnings
fire on the real order the moment the card is created. The owner's instinct was not wrong — it was
describing the app this phase builds, not the one he has.

> *Reached the repository 2026-09-17 (day 15b).* Written 2026-09-16 and described in `c00d5b7`'s
> message ("plan-first correction"), but that commit did not contain it, and `PHASE5_BEFORE_MT5_SPEC.md`
> §4 cited a section that did not exist. `CLAIMS_AUDIT.md` instance 7.

### 13.2 Slippage becomes visible for nothing

Step 6 already exists in the app: `from_plan_card_id`, write-once, and the "record trade" path.

When the trade is filled from the deal while the plan holds the terminal's own pre-fill numbers,
**the difference between the two is slippage, recorded without anyone typing it.** That is the
plan-versus-trade symmetry of `POSITION_COLUMNS` finally paying for itself. Say so in the decision
log when it lands — it is the first thing in this project that measures execution rather than
intention.

### 13.3 Step 7's "error" is not an error the app can make yet

He asked for an error at the end of the day when there are more `#trade` cards than `#result` cards.

**The count is easy. The judgement is not.** A trade opened today and closed tomorrow legitimately has
no result today, and an alarm that is wrong on every overnight position is an alarm he will learn to
ignore — and it will be ignored on the day it is right.

So it splits in two:

- **In the journal alone, needing nothing from MetaTrader:** a neutral tally of the day — how many
  trades, how many results — stated plainly when they differ, never coloured as a fault. **This is
  scheduled outside this phase** (day 14f §6) precisely because it needs no terminal.
- **In this phase:** once the terminal can say whether a position is still open, the tally becomes a
  real finding — *"this trade is closed in MetaTrader and has no result"* — and only then is it an
  error, because only then does the app know one.

### 13.4 Step 8, against §12's fence

§12 rules reconciliation out of scope, on the grounds that it is *"a background comparison between
two systems"*. **That fence holds, and step 8 does not breach it**, for one reason: §10's line is
about **moving data**, and a report moves none.

So the month-page button is permitted **as a report**, with two constraints:

- **It is not called "sync".** The word promises that the app will make the two match, which means the
  app writing cards from terminal data on its own. It states differences; he decides.
- **It creates nothing.** Every card still comes from a fill he initiated and confirmed. §10's
  sentence — the button is the only thing that moves data — is unchanged; this button moves none at
  all.

What §12 still rules out is the *background* version: the app noticing on its own that a plan's order
has left the terminal. That stays out, and still wants a month of evidence.

### 13.5 What the app still does not know: placed versus filled

His flow has three states — order placed, position open, position closed. **The schema has none of
them.** "Open plan" is derived from the journal: a plan with no trade recorded from it. That happens
to line up with "placed and not yet filled", but it lines up by coincidence, not by fact — a plan
whose order he cancelled in MetaTrader is still an open plan to the app.

Amendment 1's `plan_source` does **not** close this. It records where the numbers came from at fill
time, not what the order is doing now.

**Do not add a live state column in this phase.** Naming the gap is the work here: whoever reads the
open-plans strip should know it is a journal fact, not a terminal fact. If it turns out to matter, it
is §12's reconciliation under another name, and it waits for the same evidence.

## 14. What this reorders

0. **The read-only guard test** — §4, before any connector code (D-234). It is not a fill and it
   removes no typing. It is here because everything below lands under it.
1. **`#plan` fill from `orders_get` / `positions_get`** — §13.1. First fill. **New code, not a port**
   (§3's note): the connector has never called either function, so its read path, normalisation and
   mocks are written here. Its cost was estimated as if it were a port.
2. **`#trade` fill from the deal**, via the existing record-from-plan path — §13.2.
3. **`#result` fill** — turns step 7 from three typed fields into one confirmation.
4. **The month-page report** — §13.4, and only as a report.

The order is by how much each one removes typed numbers from a step where a typed number can be
wrong, and §13.1 is first because it is also the one with a deadline.

---

# Amendment 3 — the target flow of this phase. 2026-09-17

## 15. The flow this phase builds toward

§13.1.1 said that, **as the app stood before this phase**, writing the `#plan` after the order fights the tool, and
gave three reasons. **Two of the three were reasoned from a wrong premise, and the owner has corrected it: the
numbers do not originate in the app. They originate in TradingView.**

```
plan-first    read TradingView → type into Hamrah → paste four times into MetaTrader
order-first   read TradingView → type into MetaTrader → one click in Hamrah
```

Order-first is fewer steps and **one transcription instead of two — once the fill exists.** The volume
calculator is not lost: `ScratchCalculator` already sizes a position without creating a card, so sizing
happens before the order, and the plan card is filled after it.

> **The target flow of this phase:** analysis in TradingView → size in the calculator → place the order in
> MetaTrader → fill the `#plan` from the terminal in one click → `#trade` from the deal → `#result` from the
> closing deal.

**§13.1.1 is dated, not wrong.** It describes the app before this phase; this section describes where the
phase is going. Until the `#plan` fill ships, §13.1.1's interim flow still applies.

## 16. Open questions recorded on day 16, each against the session that must answer it

| question | why it is open | answered by |
|---|---|---|
| ~~**What identifies "the same account"**~~ | **Ruled 2026-09-17 (day 16): §17 below.** `accounts` gains a nullable broker account number by `ALTER TABLE`; null asks once, set-and-matching proceeds, set-and-not-matching **refuses** | ruled; built with the `#plan` fill (D-244) |
| **How is the broker offset measured?** | §5's correction: the reference configured it | the `#trade` fill, first decision |
| **Amendment 1's plan-path assertion** (the plan fill calls only `orders_get` and `positions_get`) | there is no plan-fill path to name yet; today's whole connector satisfies it, because no history call is on the allow-list | written first in the `#plan` fill session, before its code |
| **Stop-limit orders:** is the entry `price_stoplimit` and the trigger `price_open`? | normalised that way on day 16 (`normalize.py`), never seen on the live terminal | checked on the live terminal before a `#plan` is filled from one |

## 17. Which account the terminal is — ruled 2026-09-17 (day 16), built with the `#plan` fill

**The gap.** The journal's account and the terminal's account are two different things and can disagree.
`accounts` holds name, type, broker and currency, and **no broker account number**, so nothing in the app could
tell whether the terminal it is reading is the account the card belongs to. HAMRAH's demo gate was covering that
by accident, and the journal does not port it (D-238).

**The column.** `accounts` gains a **nullable** broker account number — `ALTER TABLE` only, the same shape as the
three threshold columns of migration 0005, **no rebuild**.

**The three states, and what each does at fill time:**

| the column | what happens |
|---|---|
| **null** | the first fill **asks once, explicitly**: *"link this journal account to Alpari 53080421?"* An explicit one-time decision, never a silent bind — and no setup field he has to know about before he starts |
| **set, and matching** | proceed |
| **set, and not matching** | **refuse** |

**`account_type` is not checked separately.** If the login matches, the type matches by definition.

**The escape hatch is the account form**: he can change the bound account deliberately, if he really moves brokers.

**The column lands with its reader, not before** (owner's ruling, day 16, on the fence that kept it out of that
session). It is the same rule that has deferred `risk_amount_minor` for weeks: **a column nothing reads is a
column whose shape can be wrong without anyone finding out.** So the `ALTER TABLE`, the question, the match and
the refusal are one piece of work, in the `#plan` fill session.

### Why this refuses, and why that is not a breach of the advisory-only rule

> **A warning about his judgement never blocks. A mismatch between two systems is not a judgement — it is an
> error, and it blocks.**

`SPEC.md` §2's second half — *a warning never blocks a save* — holds because **the journal records what he did,
including what he should not have done**: a 2% risk against his own 1% ceiling is a fact about his trading, and
the app's job is to record it, not to prevent it.

This is not that. Filling a prop journal from a demo terminal is **not a decision being recorded; it is data
imported from the wrong machine**, and it produces numbers that look right and are wrong, with no recovery but
noticing. That is the boundary, written here so this is not later "softened" to a warning for consistency with
the others.

## 18. Starting the connector — decided, and not today

`pnpm connector` in its own window is **today's scaffolding, not the answer.** The answer is the mechanism the
journal server already uses: **`scripts/install-startup.ps1`, hidden, at logon** (D-194–D-198).

Two things it is deliberately **not**:

- **not a button in the app**, and
- **not a process the Node server spawns** — that would give the app a capability it does not have, and couple
  the journal to the connector, which §9 keeps independent on purpose.

**It belongs to the session that builds the fill**, not to a session of its own, and it is written here so it is
not reinvented as a button by whoever next finds `pnpm connector` inconvenient.
