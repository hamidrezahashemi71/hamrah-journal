# Day 16 — the MetaTrader phase begins: the guard, the connection, and proof it is optional

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are starting the **MetaTrader phase** of HAMRAH-JOURNAL. Phase 5 is closed: `88d1d44`, the claims
audit done for the documents this phase is built from, the automatic backup seen to run and a restore
walked end to end.

**This session fills no card.** It establishes the three things everything after it rests on. About
6–7 hours.

---

## Read

1. **`PHASE2_MT5_FILL_SPEC.md`** — all of it, including both amendments. It is the specification.
2. `CLAIMS_AUDIT.md` — what in that spec was found false, and what it relies on without saying so
3. `PHASE5_BEFORE_MT5_SPEC.md` §8 — the one remaining rebuild reason and its gate
4. `SPEC.md` §2's advisory-only block (D-207/D-228), `CLAUDE.md`, `ARCHITECTURE.md` §7 and the five
   banners
5. `server/main.ts`, `server/db/paths.ts`, `client/app/useResource.ts`

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

## The flow this phase is building toward — it is not the one in §13.1.1

`PHASE2_MT5_FILL_SPEC.md` Amendment 2 §13.1.1 says that **today**, writing the `#plan` after the order
fights the tool, and gives three reasons. **Two of those three were reasoned from a wrong premise and
the owner has corrected it**: the numbers do not originate in the app, they originate in TradingView.

```
plan-first    read TradingView → type into Hamrah → paste four times into MetaTrader
order-first   read TradingView → type into MetaTrader → one click in Hamrah
```

**Order-first is fewer steps and one transcription instead of two — once the fill exists.** The
volume calculator is not lost: `ScratchCalculator` already sizes a position without creating a card,
so the sizing happens before the order and the plan card is filled after it.

> **The target flow for this phase: analysis in TradingView → size in the calculator → place the
> order in MetaTrader → fill the `#plan` from the terminal in one click → `#trade` from the deal →
> `#result` from the closing deal.**

Record this in the spec as the phase's target, and mark §13.1.1 as describing the state **before** this
phase rather than the intended end state. It is not wrong; it is dated, and a reader who finds it
without that mark will build toward the wrong thing.

---

## 0. The read-only guard. First. Before any connector code exists.

MT5 §4 and §14 item 0, D-234. **This is not a formality and its ordering is the point.**

> A guard written after the code it guards is written against what that code happens to do. Written
> first, it is written against the rule.

- It forbids `order_send`, `order_check`, `order_calc_margin`, `order_calc_profit` and any order
  submission or position modification, anywhere in the MetaTrader path, **forever**.
- An AST walk, the way the float and digits guards work — not a grep for a string.
- **Prove it red before there is anything to guard:** add a file that calls `order_send`, watch the
  guard fail for that reason, delete it. The test's first red run is against a deliberate violation,
  not against an empty tree.
- A guard that passes because there is no code to scan is a guard that proves nothing. **Make sure it
  would fail** — and say in the decision how you established that.

`CLAIMS_AUDIT.md` records that this guard did not exist while the whole project cited it as a safety
net. It exists as of today or this session did not happen.

## 1. Port the connector — find it before writing anything

MT5 §3: *"Don't write the connector — port it."* The audit found the existing connector reads only
`digits` and has never called `orders_get` or `positions_get`.

**So the first question is where that connector is.** It is not in this repository. Find it — the
owner's other work under `C:\Forex Trading\` — read it, and report:

- where it lives, and what it currently does
- what of it ports cleanly, and what has to be written new
- the Python version and the `MetaTrader5` package version it runs against

**If you cannot find it, stop and say so** rather than writing a new one. The spec's instruction to
port rather than write was a cost assumption, and if it is wrong the phase's estimate changes again —
which is exactly the kind of thing the audit exists to stop happening silently.

### What today's connector must do, and no more

```
initialize / login / shutdown
terminal_info      is a terminal there, and which
account_info       which account, which broker, which currency
```

Nothing else. **No symbol reads, no orders, no positions, no history** — §2's list is tomorrow's.

## 2. The connector is optional, always — and that is what today proves

MT5 §9. This is the claim most likely to be quietly broken, because the person building it always has
a terminal running.

> **Every existing test passes with no terminal, no Python, and no connector configured. The app is
> identical to `88d1d44` when MetaTrader is absent.**

- The whole `pnpm verify` suite runs with the connector unreachable. It does today; it must still.
- **Prove it the §7 way in the other direction:** make the connector's absence throw somewhere in a
  normal path, watch a test go red for that reason, revert.
- A friend installing v1.0 will have no Python (`V1_DISTRIBUTION_SPEC.md` §7). That is not an edge
  case; it is the majority of users of this app.

## 3. Can we see it — a read-only list, displayed and wired to nothing

The end of today is something the owner can look at:

**Pending orders and open positions, read from the terminal, listed.** Symbol, direction, volume,
entry, stop, target, ticket. Nothing else, and **nothing connected to any form.**

Why a list before a fill: it proves the read path end to end — connection, call, normalisation,
transport, render — **before any of it is wired into a card that writes to his journal.** If the
numbers are wrong, they are wrong on a screen, not in a row.

- **The ticket is displayed in its namespaced form** — `ORDER:<n>` or `POSITION:<n>`, D-233 — from the
  first moment it is visible, so nobody ever sees a bare number and reasons about it.
- **Money and prices cross the boundary as integers**, MT5 §6. A float that reaches a display is a
  float that will reach a column.
- **The broker clock**, MT5 §5 — the fourth instance of a known defect class. Read §5 before rendering
  a single timestamp.
- When the terminal is absent: the list says so plainly and the rest of the app is untouched. Not an
  error, not a spinner that never resolves — absence, stated.

## 4. Two decisions already made — apply them, do not re-open

- **`DEAL:<n>` is a third prefix.** The prefix comes from the MT5 function the value came from
  (D-233), and a deal is its own object with its own ticket.
- **Uniqueness is per (kind, ticket).** A `#plan`, a `#trade` and a `#result` about one position are
  three records of one thing, not three counts of it. Double-counting means two cards **of the same
  kind** holding one ticket.

Neither is built today — there is no ticket column yet. They are here so §3's display does not invent
a third convention.

---

## What today is NOT

- **No card is filled, no form is touched, no schema changes.** No migration today.
- **No `symbol_info` reads.** `trade_tick_value`, `trade_tick_size`, `volume_step`, `volume_min` and
  the tick-to-price-unit conversion are new code and they size positions — they get their own session
  and a check against the live terminal.
- **No history, no deals.** `#trade` and `#result` are later.
- **No `cards` rebuild.** Its one reason is Net R, and its gate is the cost columns.
- **No orders placed, ever.** §0.

## The sequence

1. Read the spec and the audit. **Then §1's search** — where the connector is decides the plan.
2. Report §1's findings and **stop for the owner if the connector cannot be found or does not port.**
3. Plan in plan mode. **About 6–7 hours. If the plan is over 9, something from tomorrow has been
   pulled in.**
4. Run **`scope-warden`**. Binding. §0 and §2 are not cuttable: one is the phase's safety property and
   the other is what keeps the app usable for anyone without a terminal.
5. Build: §0 and its red run → §1 → §2's proof → §3.
6. `pnpm verify` and `pnpm test:smoke` green **with the terminal closed**, then again with it open.
   Both directions, both themes, no existing test file modified.
7. Run **`data-integrity-reviewer`** — new code at a boundary where numbers become money.
8. Append decisions. Commit.
9. Hand him a browser list, and say plainly what tomorrow's session costs now that §1 is known.

## Done means

Nothing in this repository can place an order, and a test proves it against a real violation. The app
can see his terminal. The app is exactly what it was yesterday when it cannot. And he can look at a
list of his own pending orders inside his own journal, with the numbers right, before a single one of
them is allowed near a card.

---

## On premises

Verified in this conversation: the automatic backup has run and a restore was walked end to end; the
audit is done for `PHASE2_MT5_FILL_SPEC.md` and its amendments, and its false claims are corrected in
`88d1d44`; `ScratchCalculator` exists and sizes a position without creating a card.

Not verified: **where the existing connector lives, what it does, and whether it ports** — §1 is the
session's first real work for that reason. Nor: whether Python and the `MetaTrader5` package are
installed on this machine at all, which §1 reports.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
