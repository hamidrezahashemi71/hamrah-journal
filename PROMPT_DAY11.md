# Day 11 kickoff — the `#plan` card, the risk calculator, and 24-hour time

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Days 1–10 are done and committed. The owner has now used the
app: he back-filled real `#trade` cards by hand, and that session produced the requirements below.

**Phase 2 has been triggered.** `SPEC.md` §2 records it as approved-and-deferred with the trigger
*"days 10–11 closed, plus one week of real journal use."* Real use has begun and has already
corrected the design, which is what the trigger was for. The owner has approved starting now.

## Read, in this order

1. `CLAUDE.md` — priorities, rules
2. `ARCHITECTURE.md` — the whole decision log, the ⚠ banner above §6, §7 testing, §8 who writes it
3. `SPEC.md` §2 (the phase-2 block) and §8
4. **`PHASE2_PLAN_CARD_SPEC.md` — ALL of it, Parts 1 to 5.** The document has grown since this brief
   was first written, and the later parts correct the earlier ones:
   - **Part 1** — the reasoning, and still binding on §3–§6 (scaled prices, instruments, the maths)
   - **Part 2** — supersedes Part 1 §2: the lifecycle, the fields, the recompute table
   - **Part 3** — `balance_at_plan_minor`, the instruments dialog, and **§16: which columns must be
     in migration 0002**
   - **Part 4** — the scratch calculator and the component seam it requires
   - **Part 5** — the calculation runs in **opposite directions** on `#plan` and `#trade`
   Reading only Part 2 will produce a migration that has to be redone.
5. `PHASE2_MT5_FILL_SPEC.md` — **not built today**, but read **Amendment 1 §11**: it adds a
   `cards` column that migration 0002 must carry. The rest of that document is read only so that
   today's schema does not make it expensive later.

Then `react-best-practices` and `composition-patterns` before writing components, and
`ui-ux-pro-max` before designing the plan card's form — it is the densest form in the app.

## What today is

| | |
|---|---|
| **24-hour time everywhere** | no AM/PM in any input or display, any card kind. Part 2 §12 |
| **`instruments` table** | one seeded row: XAUUSD. Part 1 §4 |
| **The risk calculator** | pure, `server/domain/risk.ts`. Part 1 §5 |
| **Risk fields on `#trade`** | Part 2 §10 |
| **`#plan` — the fifth card kind** | Part 2 §9, §10 |
| **Plan → trade linkage and the button** | Part 2 §9 |
| **"Open plans" — derived** | Part 2 §9 |

**This is probably more than one day.** Plan it honestly, and let `scope-warden` split it. If it
splits, the natural seam is: the calculator and `#trade`'s fields first (they stand alone and are
immediately useful), then `#plan` and the linkage.

## ⚠ Before writing migration 0002 — added after this brief was first written

Two columns joined the `cards` rebuild after the original brief. **Both must be in migration 0002**,
and the reasoning is the same one already applied to `timeframe` on `PLAN`: the rebuild freezes the
table, so everything foreseeable goes in once.

**1. `balance_at_plan_minor INTEGER`** — Part 3 §14.
The derived balance at the instant the card was saved. Risk percent and risk money are derived from
**this**, never from the live balance. Otherwise a plan made at $10,000 with 1% risk reports 0.83%
once the account reaches $12,000 — a figure that was never true and that nobody chose. The owner's
own `COMPLIANCE_ENGINE_SPEC.md` reaches the same conclusion for `RISK_PCT_MAX`.

**2. `plan_source TEXT`** — MT5 spec Amendment 1 §11.
`NULL | 'PENDING_ORDER' | 'OPEN_POSITION'`, with `CHECK (plan_source IS NULL OR kind = 'PLAN')`.
`NULL` means hand-written. **This one is the urgent half**: the CHECK is kind-conditional, so SQLite
cannot add it by `ALTER` later — deferring it costs a second full table rebuild, and that rebuild is
the one that drops `cards` with cascade live.

The instruments table also gains `value_source` and `updated_at` (Part 3 §15) — that is a new table,
so no rebuild is involved.

---

## The five things most likely to go wrong

**1. `#plan` must not mutate into `#trade`.** The button **creates a linked trade card**;
the plan is not modified, not consumed, not deleted. `from_plan_card_id` is
`REFERENCES cards(id) ON DELETE SET NULL` — never `CASCADE`, because deleting a plan must not take a
real executed trade with it.

If the plan becomes the trade, the intended numbers are gone and *"did I do what I said?"* is
unanswerable forever. That question is the whole reason this feature exists.

**2. No status column on plans.** "Currently placed" is *a `#plan` with no `#trade` linking to it* —
a left join, derived at query time. A `PLACED/FILLED/CANCELLED` enum is a second source of truth that
will drift from the link, and the day it drifts the list is wrong with nothing to show for it. Same
reasoning as D-003 and the balance.

**3. Prices are scaled integers, not floats.** Part 1 §3. `entry_price_scaled`, `stop_price_scaled`,
`target_price_scaled`, scaled by the instrument (XAUUSD → 100, so 4394.12 stores as `439412`).
**Extend the float guard test to `_scaled` identifiers** — this is a new place floats can enter, and
the existing guard only looks at `_minor`.

**4. The recomputation table in Part 2 §11 is a specification, not a suggestion.** Which field moves
when another is edited is the difference between a form that helps and one that fights the user.
Implement exactly that table, and unit-test each row of it. Volume always rounds **down**; the number
displayed is the realised risk after rounding, never the intended one.

**5. This is the first fifth card kind — the registry criterion is now under test.**
`SPEC.md` §9: adding a kind takes under an hour, one folder plus one migration. Two things are being
measured and must not be conflated:

- **The registry work must be one folder plus one migration.** If the picker, the list, the routes or
  the repositories need touching, the registry has leaked — fix that before continuing, and report it.
- **The feature work is legitimately larger** — a calculator, an instruments table, cross-field
  recomputation, a linked card. That is not leakage and does not count against the hour.

Report the two numbers separately. This is the first honest measurement of the project's second
completion criterion.

## What today is NOT

**No MetaTrader connector.** `PHASE2_MT5_FILL_SPEC.md` is a separate phase with its own trigger. Read
it only to avoid schema decisions that make it expensive — in particular, leave room for
`mt5_ticket` and `mt5_raw`, and do not invent a competing way to record where a number came from.

**No statistics across cards.** Plan-versus-trade comparison, adherence rates, how often a warning
was ignored — all still out. The data to answer them is being recorded deliberately; reading it back
is a later phase. `SPEC.md` §2 is unchanged on this.

**No ordering repair.** Part 2 §13: back-filled cards carry the instant they were *written*, not the
instant things *happened*, and that is deliberately left alone. Ordering is derived from the instant
at query time and never stored (D-026), so a later correction — by hand or from MT5 — re-orders the
day and re-numbers the balance rail for free. Do not build a repair tool and do not ask the owner to
fix them by hand.

## The sequence

1. Read the documents above.
2. Plan in plan mode, hours per item, with an explicit split if it exceeds the day. Check the
   arithmetic.
3. Run **`scope-warden`**. Binding. Give it the split question directly.
4. Show the plan and wait.
5. Build. 24-hour time first — it is small, it is global, and it touches existing behaviour that
   later work will build on.
6. Run **`data-integrity-reviewer`** — new columns, a new FK, money and scaled prices, a new
   migration. Required, on a different model than the one that wrote the code.
7. `pnpm verify` and `pnpm test:smoke` green. Verify the form's recomputation behaviour **in a real
   browser** — days 7, 8 and 9 each shipped a defect that every test passed over.
8. Append decisions to `ARCHITECTURE.md` §6. Report the two registry numbers from item 5.
9. Stop. Report what is green, what is left, hours, and whether the split happened.

## Done means

He can write a plan with intended entry, stop, target and size; the app computes the lot for 1% risk
and shows risk and R:R as he types; when the trade is taken, one button creates a linked trade card
he then corrects to what actually filled — **and the plan still says what he intended.**

Start by reading.
