# Day 18 — the `#plan` fill: the reason the MetaTrader phase exists

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Day 17 is committed (`93bb7a7`): the sticky header, the day's
control bar, folded-by-default, the 15-second delete window and bulk selection.

**This is the session the whole MetaTrader phase was built for.** Day 16 proved the read path on a
screen; today it reaches a card. About **7–9 hours**, and §0 may change that number before you plan.

Three decisions already say "built with the `#plan` fill" — **D-244**, **D-245** and the live check
`D-242` deferred. They are this session. A fourth thing is **not** decided anywhere and §0 is it.

---

## Read

1. **`PHASE2_MT5_FILL_SPEC.md`** §13, §17, §18, and both amendments
2. **D-233, D-236, D-238 through D-245** in `ARCHITECTURE.md` — this session executes four of them
3. `shared/schemas/terminal.ts`, `server/terminal/connector.ts`, `client/features/terminal/`
4. `shared/schemas/primitives.ts` (`SymbolSchema`), `shared/card-kinds/position.ts`
   (`POSITION_COLUMNS`), `server/db/migrations/0002_plan_and_instruments.sql`
5. `server/db/migrations/0005_account_thresholds.sql` — the `ALTER TABLE` shape D-244 names
6. `CLAUDE.md`, `ARCHITECTURE.md` §7 **and its five banners**

## The rule

> **Every existing behavioural test passes unmodified.** Day 17 spent this session's exception
> already; there is none left.

---

## 0. One measurement, before you plan anything — 15 minutes

**There are three spellings of a symbol in this repository and nothing maps between them:**

```
terminal   BrokerSymbolSchema   z.string().min(1).max(32)        whatever MT5 says
card       SymbolSchema         /^[A-Z0-9]{3,12}$/               "expected a symbol like XAUUSD"
journal    instruments.symbol   PRIMARY KEY, one row: 'XAUUSD'
```

If his broker calls gold `XAUUSD`, the fill works today and §3 is thirty minutes. If it calls it
`XAUUSD.m`, `GOLD` or `XAUUSDm`, then **the string the terminal returns cannot be written to a card
at all** — the dot fails the regex — and §3 is the session.

So, with his terminal open and an order on the chart:

```
pnpm connector          # in its own window, day 16's scaffolding
# then open #/terminal and read the symbol column
```

**Report the exact string, and the `price_scale` the terminal reports beside it**, before planning.
Do not guess it from `XAUUSD` and do not plan around both cases. One command answers it.

> This is the same question `V1_DISTRIBUTION_SPEC.md` §6 says is the largest unknown in the v1.0
> phase. It has arrived a phase early because the fill cannot avoid it.

## 1. Migration 0008 — two columns and one index

**`ALTER TABLE` only. No rebuild.** The `cards` rebuild has exactly one reason — Net R — and its gate
is the cost columns, which are two sessions away (`PHASE5_BEFORE_MT5_SPEC.md` §8). Nothing here opens
it.

- **`accounts`** gains a nullable broker account number. D-244 names 0005's threshold columns as the
  shape; follow them exactly, including the comment style.
- **`cards`** gains a nullable `ticket TEXT`, with a CHECK matching `TicketSchema`'s regex —
  `^(ORDER|POSITION|DEAL):[1-9][0-9]*$`. `ALTER TABLE ADD COLUMN` accepts a CHECK and validates the
  rows already there; all of them are NULL, so it passes.
- **A partial unique index on `(kind, ticket) WHERE ticket IS NOT NULL`.**

### Why the index is today's and not the `#trade` session's

It is the double-fill guard. Without it, pressing the fill twice on one order writes two `#plan`
cards about one position, and nothing in the app would ever say so. D-233's rule makes it sound:
three kinds about one position are three records of one thing, not three counts of it — so
uniqueness is per **(kind, ticket)**, never per ticket.

**Prove it red**: two `#plan` rows with one ticket must be refused by the database, not by a check in
the repository. Write that test and watch it fail with the index removed.

## 2. The account binding — D-244, built as ruled

Null → the first fill asks once, explicitly, naming the terminal's account. Set and matching →
proceed. Set and not matching → **refuse**.

The sentence that decides it is already in the decision log and does not need re-deriving:

> *"A warning about his judgement never blocks. A mismatch between two systems is not a judgement —
> it is an error, and it blocks."*

`account_type` is not checked separately: if the login matches, the type matches by definition. The
escape hatch is the account form, for a deliberate change of broker.

### The same rule covers a second mismatch, and it is easy to miss

The terminal reports `price_scale`. `instruments` stores `price_scale`. **If they disagree, that is
the same class of error and it refuses the same way** — a scale off by ten is every price on the card
wrong by a factor of ten, and it looks like a real number.

Say this in the decision as an application of D-244, not as a new rule.

## 3. The symbol mapping — §0 decides its size, but not its rule

**The rule holds either way: the journal's instrument is never guessed from the broker's string.**

- No suffix stripping. No prefix matching. No falling back to the single seeded row because it is the
  only one.
- An unmapped broker symbol makes the fill **refuse, naming the symbol**. It does not fill partially
  and it does not create an instrument by itself.

`XAUUSD.m` and `XAUUSD` may be the same market with a different contract size, and
`value_per_unit_minor` is a multiplier on the money at risk of every card filled afterwards. A wrong
one is not a wrong label — it is a wrong lot size, which `V1_DISTRIBUTION_SPEC.md` §6 calls the most
expensive failure this app could produce.

**If §0 shows a mismatch**, the mapping is a nullable unique `broker_symbol` column on `instruments`,
in the same 0008 — so a second symbol stays a row, the way 0002's own comment intended, and not
another migration. Per-account mapping is a v1.0 question (two friends, two brokers) and is **not**
today's; say so rather than building for it.

## 4. The fill itself

> From `#/terminal`, one control per pending order → **a `#plan` form, pre-filled, that he reviews
> and saves.**

### It opens a form. It does not write a card.

`SPEC.md`'s own line decides this: *derive what is a function of recorded facts, record what was a
human decision.* MetaTrader supplies a plan card's **numbers**; it does not supply its **existence**.
A card that appears in his journal because a button was pressed is a fabricated record that looks
exactly like a real one — D-024, D-026, D-045, three times over.

He must see the numbers before they become a row. That is also the only thing that makes §0's
measurement survive contact with a real order.

### What is filled

Symbol (after §3's mapping), direction, volume, entry, stop, target, and the ticket in its namespaced
form. That is all of `POSITION_COLUMNS` that MetaTrader knows.

### What is NOT filled, and why it must be said out loud

**Timeframe, body, and the reason he took the trade.** Those are the entire content of a plan as a
judgement, and MetaTrader has no opinion about them. A fill that leaves them empty is correct.

### The time is not touched

**The form opens the way a new card opens** — D-211's `clockNow`, his clock, his machine. The order's
setup time is not read and not written.

This is deliberate and it is worth one line in the decision: MT5 §5's broker clock is a **known defect
class this project has already committed three times**, and it is the first decision of the `#trade`
session, where deals genuinely carry times. Reaching for the order's timestamp today drags that
question into a session with nothing prepared for it. A `#plan` records when *he* planned, which is
now; if he fills from an order placed yesterday, the normal date and time fields are right there and
he corrects them himself.

### `MonthPage.tsx` is at exactly 250 lines

Day 17's report flagged it: at the rule's limit, so the next session touching it must extract
something. **This session touches it** — the fill lands a pre-filled form in the day view.

> **Do the extraction first, as its own commit, before any fill code.** A refactor and a feature in
> one diff is a diff nobody can review, and `data-integrity-reviewer` is coming to this one.

## 5. The connector starts at logon — D-245, and this is the cuttable item

`scripts/install-startup.ps1`, hidden, the same mechanism as the journal server (D-194–D-198). **Not
a button in the app. No `child_process` anywhere in `server/`.**

`pnpm connector` in its own window is day 16's scaffolding and it stops being the answer today.

**If the plan runs long, this is what `scope-warden` cuts** — §0 through §4 are the session; this is
the one piece that can be a half-hour of its own another day. Say so to `scope-warden` rather than
letting it choose.

---

## What today is NOT

- **No `symbol_info` reads.** `trade_tick_value`, `trade_tick_size`, `volume_step`, `volume_min` and
  the tick-to-price-unit conversion size positions; they get their own session against a live
  terminal. §3 maps an instrument; it does not compute one.
- **No `#trade`, no `#result`, no history, no deals.** `DEAL:` stays a prefix with nothing behind it.
- **No money and no timestamp from the terminal.** §2's `price_scale` check is not money.
- **No `cards` rebuild.** §1.
- **No orders placed, ever, and the read-only guard is not touched.** D-236.
- **No new Farsi beyond this session's own strings**, and they go to `FARSI_COPY_REVIEW.md` §22 as
  proposed, awaiting his ruling — §21's twelve are still unapproved.

## The sequence

1. Read. **Then §0**, with his terminal open. Report the string before planning.
2. Plan in plan mode. **7–9 hours after §0 is known. If the plan is over 11, something from the
   sizing session has been pulled in.**
3. Run **`scope-warden`**. Binding. §1 through §4 are the session; §5 is the cut.
4. Show the plan and wait.
5. Build: `MonthPage` extraction (own commit) → §1 and its red proof → §3's mapping → §2 → §4 → §5.
6. **`pnpm verify` only.** Do not run `pnpm test:smoke` after it — it is `pnpm test:e2e`, which
   `verify` has just run. Both directions, both themes, **with the terminal closed**, then again with
   it open.
7. Run **`data-integrity-reviewer`**. This is the session where a number from another process becomes
   a row in his journal; it is the highest-value review in the project so far.
8. Append decisions. Commit.
9. **The live check D-242 deferred, and it is the point of the day**: he places one real pending order
   on his demo account, fills a `#plan` from it, and every figure is compared **digit for digit**
   against MetaTrader's own Trade tab — symbol, direction, volume, entry, stop, target, ticket. Hand
   him that as a checklist, not a summary.

## Done means

He places an order in MetaTrader, presses one control in his journal, and a plan card opens already
carrying every number he would otherwise have typed — with the symbol proven to be the instrument the
risk maths uses, the account proven to be the account, the ticket recorded so the trade and the result
can find it later, and the judgement still entirely his to write.

---

## On premises

Verified in the repository on 2026-09-18: `accounts` has no broker account column; `cards` has no
`ticket` column; migrations end at `0007_soft_delete.sql`; `instruments` holds exactly one seeded row,
`XAUUSD`, `price_scale` 100; `SymbolSchema` is `/^[A-Z0-9]{3,12}$/`; `BrokerSymbolSchema` is
`z.string().min(1).max(32)`; `TicketSchema` already exists with the three-prefix regex; `MonthPage.tsx`
is at 250 lines.

Verified from day 16's decisions: the terminal read works against account 53080421, Alpari demo, and
the digit-for-digit check has never been done because there was no order to do it against.

**Not verified — §0 exists for this:** what his broker actually calls his instruments, and whether the
`price_scale` the terminal reports equals the seeded 100.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
