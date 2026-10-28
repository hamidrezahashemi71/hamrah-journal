# Day 11c′ — the linkage, and the defect class that has now cost three bugs in one session

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. 11c is committed as `4c18d50`. `#plan` exists, its form
computes live, the backup ran against the real journal and restored clean. 717 unit · 218
integration · 18 e2e.

**The plan and the trade are still two unconnected cards.** That is today.

---

## First: three of your own findings are one defect, and it deserves a name

D-097, D-101 and D-102 are not three bugs. They are three instances of **absence encoded as a value
that is legal in the domain**:

| | the absence | the legal value it wore |
|---|---|---|
| D-097 | "this target is not finished being typed" | `undefined` from a lenient parse → saved as no target |
| D-101 | "he has not described a position" | empty boxes → inferred no position, discarding `SHORT` and `2.00%` |
| D-102 | "the balance has not loaded" | `?? 0` → a real, sizeable, wrong number |

Each one is invisible to every layer below the form, because **the value that arrives is valid**.
Nothing can object. That is why six consecutive sessions have had their worst defect found by a
person in a browser rather than by 953 tests.

Your own sentence for D-101 is the sharpest statement of it in the project:

> *"has a position" was inferred from which boxes were full rather than tracked from what he did.*

### The rule this sits against, and its edge

`ARCHITECTURE.md` D-003 says: derive, don't store. No balance column, no status column. That rule is
right, and D-101 is what happens when it is applied one step too far. The line:

> **Derive what is a function of recorded facts. Record what was a human decision.**

The balance is a function of the RESULT cards — derive it. An open plan is a function of the link —
derive it. *Whether he meant to describe a position* is not a function of anything on the row: a
half-filled form and an abandoned form contain the same bytes. That has to be recorded.

Put this in `ARCHITECTURE.md` as a standing note beside the `day`/`occurred_at` banner. It is the
second class in this project to earn one, and it has three instances in a single session.

### Two mechanical guards, both cheap

**1. Ban absence-as-zero on domain numbers.** A lint or guard test in the existing AST family
(`no-float-money.test.ts` already walks for `_minor`, `_scaled`, `_bp`, `_hundredths`): flag
`?? 0`, `|| 0` and `?? ''` applied to any identifier carrying those suffixes, or to `balance`.
D-102 was exactly this shape and the next one will be too.

**2. The round-trip test the suite has never had.** Every defect in this class survived because unit
and integration tests call the API directly, and the e2e specs assert what they were told to assert.
None of them do the one thing he does every day:

```
for each card kind:
  fill EVERY field through the DOM, as a human types
  save
  reload the page
  assert every field reads back what was typed
```

One parameterised spec. It would have caught D-097 and D-101 together, and it will catch the next
one before he does. Build it **before** the linkage, so today's new fields are covered by it on the
way in rather than after.

If `scope-warden` has to cut something today, cut the scratch calculator, not this.

---

## Read

1. `CLAUDE.md`, `ARCHITECTURE.md` (through D-102, both banners, §7, §8)
2. `PHASE2_PLAN_CARD_SPEC.md` **Part 2 §9** — the lifecycle, the button, the derived open-plans list.
   Part 4 §20 for the scratch calculator.
3. `SPEC.md` §2, §8, §9
4. `server/repository/cards.ts` and the `TradePayloadSchema` — you left two tests asserting the
   column's absence so this session opens red. Start there.

Then `react-best-practices` and `composition-patterns`.

---

## What today is

**1. The round-trip spec** (above). First, so everything after it is born covered.

**2. The linkage.** `from_plan_card_id` declared in the payload schema and written through.
`ON DELETE SET NULL`, never `CASCADE`.

**3. D-091's enforcement**, now unavoidable — the column becomes writable today:

- a `#trade` may link only to a card whose `kind = 'PLAN'` — never `NOTE`, `ANALYSIS` or `RESULT`
- the plan must belong to the **same `account_id`**

A CHECK cannot express either, so both live in the repository or domain layer, with a test each.
A cross-account link would put one account's plan in another's journal and make the balance rail
answer a question nobody asked.

**4. "Record the trade".** The button **creates a linked `#trade`**. The plan is not modified, not
consumed, not deleted. If the plan becomes the trade, the intended numbers are gone and *"did I do
what I said?"* is unanswerable forever — which is the entire reason this feature exists.

**5. The open-plans list.** A `#plan` with no `#trade` linking to it. A left join, derived at query
time. No status column — same reasoning as D-003.

**6. Migration 0004 — the index on `from_plan_card_id`.** You deferred it correctly, with the query
it serves. That query arrives today, so the index does too. No rebuild, so no cascade risk — but
**confirm `pnpm dev` is stopped before creating the file.** On this machine, saving a `.sql` runs it.

**7. The plan → trade e2e**, through the button, in a real browser.

**8. The scratch calculator** — Part 4 §20. The same component, a second parent, **not a `mode`
prop**. First thing to cut if the day will not hold.

---

## What today is NOT

- **No warnings.** Risk-over-threshold and R:R-under-threshold are 11d. Today computes, links and
  displays; nothing judges.
- **No plan-versus-trade comparison.** The data to answer *"how often did I do what I said?"* exists
  after today. Reading it back is a later phase with its own trigger. `SPEC.md` §2.
- **No MetaTrader.**
- **No ordering repair.** Part 2 §13.

---

## On the registry measurement — it passed, and record the caveat

7 files, no migration, nothing under `server/` touched, 218 integration tests green without an edit.
Against `SPEC.md` §9's "one folder plus one migration, under an hour", that is a pass.

The honest caveat: one of the seven was a colour, outside the kind folder. That is arguably correct —
design tokens belong centrally — but it means "one folder" is "one folder plus a token". Write it
that way in `SPEC.md` §9 rather than letting a round number stand in for what actually happened.
Your renumbering prediction was 8 and 15; the actual was 8 and 6. Record both, and that scope-warden
removed the two registry fields §8 predicted rather than adding them.

---

## The sequence

1. Read. Start from the two red tests.
2. Plan in plan mode, hours per item. Check the arithmetic.
3. Run **`scope-warden`**. Binding. If it must cut, cut item 8, never item 1.
4. Show the plan and wait.
5. Build: round-trip spec → linkage → D-091 → button → open-plans list → 0004 → e2e → calculator.
6. Run **`data-integrity-reviewer`** — a cross-entity FK with rules a CHECK cannot express, on a
   different model.
7. `pnpm verify` and `pnpm test:smoke` green. **Then a browser**, seventh session running. If it
   finds nothing this time, say so — that would be the first evidence the round-trip spec works.
8. Append decisions and the two standing notes to `ARCHITECTURE.md`. Commit.

## Done means

He writes a `#plan` before the open, sees it in the open-plans list, presses one button when he takes
the trade, corrects the `#trade` to what actually filled — **and the plan still says what he
intended.**

---

## On premises

What I verified before writing this: your 11c report, and `PHASE2_PLAN_CARD_SPEC.md` Part 2 §9 as
written on disk. What I did **not** verify: whether `from_plan_card_id` is in 0002 at all — your
report implies the column exists and only the payload schema withholds it, but confirm that in the
migration before assuming. If it is absent, it is a `0004` addition with no rebuild, not a problem.

If anything here does not match the repo, the repo is right. Say so rather than working around it.

Start by reading.
