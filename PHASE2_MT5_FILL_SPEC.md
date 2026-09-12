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

---

## 4. Non-negotiable: read-only, forever

The connector may call **only** read functions: `symbol_info`, `history_deals_get`,
`history_orders_get`, `positions_get`, `account_info`.

It may never call `order_send`, `order_check`, `order_calc_*` for submission, or anything that
modifies a position. This is `CLAUDE.md`'s advisory-only rule and TEDP's first non-negotiable, in a
repo that has not needed them until now.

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
- Instrument metadata comes from `symbol_info` — `trade_tick_value`, `point`, `volume_step`,
  `volume_min` — and **replaces the three hand-seeded rows** of that spec's instruments table. This
  is the owner's own TEDP rule: *point and tick values come from `SYMBOL_TRADE_TICK_VALUE`; never
  hardcode a pip value.* The seeded rows were always a placeholder for this.
- Extend the money guard test to the connector, in whatever form Python allows.

---

## 7. A ticket may be filled into exactly one card

Without this, filling the same deal into two Result cards double-counts it and the balance is wrong
with nothing to show for it — a silent corruption of the one number the app exists to keep.

```sql
ALTER TABLE cards ADD COLUMN mt5_ticket INTEGER;          -- NULL when hand-written
ALTER TABLE cards ADD COLUMN mt5_raw    TEXT;             -- verbatim payload, NULL when hand-written
CREATE UNIQUE INDEX idx_cards_ticket ON cards(account_id, mt5_ticket)
  WHERE mt5_ticket IS NOT NULL;                            -- partial: hand-written cards are exempt
```

The UI must say so plainly when the index refuses: *"Deal 375371967 is already on a card in this
account"* — with a link to it, not a constraint error.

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

```sql
ALTER TABLE cards ADD COLUMN plan_source TEXT;   -- NULL | 'PENDING_ORDER' | 'OPEN_POSITION'
CHECK (plan_source IS NULL OR kind = 'PLAN')
```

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
