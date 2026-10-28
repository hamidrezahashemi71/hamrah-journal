# Day 15 — one question, and an audit

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are starting **phase 5** of HAMRAH-JOURNAL. 14g is committed; day 14 is closed.

**This session writes almost no code.** It answers one question that may reorder the whole phase, and
then it reads. Both items exist because this project has four recorded instances of building on
something nothing verified.

Roughly 4–5 hours, most of it §2.

---

## Read

1. **`PHASE5_BEFORE_MT5_SPEC.md`** — §1 and §2 are today; the rest is the phase and must not be
   started.
2. `PHASE2_MT5_FILL_SPEC.md` — all of it, including both amendments
3. `server/db/migrate.ts`, `server/db/migrations/`, `server/db/connection.ts`
4. `CLAUDE.md`, `ARCHITECTURE.md` §7 and both ⚠ banners

---

## 1. The SQLite question — first, and it is not a formality

Spec §1. **Do it before planning the rest of the session**, because the answer changes what phase 5
is.

```sql
ALTER TABLE cards ADD COLUMN plan_source TEXT
  CHECK (plan_source IS NULL OR kind = 'PLAN');
```

Against a **scratch database built by the real migrations** — not a hand-written table, because the
question is about this schema, with its existing CHECKs and foreign keys, not about SQLite in general.

**Two questions, and the second is the one that matters:**

1. Does the `ALTER TABLE` succeed?
2. **Does the constraint actually refuse a violating row?** Insert a `#note` with a non-null
   `plan_source` and see whether SQLite rejects it.

> **A constraint that is accepted and not enforced is worse than one that is rejected**, because it
> looks present. If that is the outcome, say so in the plainest words you have.

Report the SQLite version (`sqlite_version()`), since this is a version-dependent behaviour and a
future reader needs to know which one answered.

### Then write the decision, whichever way it lands

- **Enforced:** `PHASE2_MT5_FILL_SPEC.md` Amendment 1's DDL is correct as written. Record that it was
  verified, with the version, so nobody re-asks.
- **Not enforced, or rejected:** Amendment 1's DDL is **wrong as written**. Say so, and lay out the two
  ways forward — a `cards` rebuild carrying all three customers (spec §8), or dropping the CHECK and
  enforcing the kind rule in code the way `link.ts` does. **Do not choose.** Put both, with costs, and
  stop for the owner.

## 2. The claims audit

Spec §2. Its scope table, its three verdicts and its stale-item question are there; follow them rather
than inventing a method.

### The four known instances, so you know the shape you are hunting

| what a document said | what was true |
|---|---|
| Part 5 and Amendment 1 of the plan-card spec existed on disk | they did not; they had only ever been shown in chat |
| a float guard already existed | it did not; the session had to write it |
| §3's rebuild recipe step 3 was a one-liner | it was the cascade trap |
| Part 3 §16 was a column list | it is two paragraphs of argument |

All four were **confident, specific, and wrong**, and every one of them was written by the owner's
assistant rather than by the agent. Weight the audit accordingly: **the documents most worth checking
are the ones written fastest and cited most.**

### Method

For each claim: **name the file and symbol that makes it true, or mark it unverified.** A claim
"verified" by another document is not verified — follow it to code or to a test, or mark it.

Three verdicts only: **verified / unverified / false.** No "probably".

### Priority, if the time runs out

1. **`PHASE2_MT5_FILL_SPEC.md` and both amendments.** The next phase is built from this file. Spec §5
   makes fixing anything false in it an exit criterion.
2. `TRADING_MATH_AUDIT_AND_PLACEMENT.md` — it is the specification for figures that size positions.
3. `SPEC.md` and `CLAUDE.md`.
4. The addenda and `ARCHITECTURE.md` §7 and its banners.
5. The remaining phase specs.

**A truthful list of the first two is worth more than a hurried pass over all five.** Say where you
stopped.

### The other direction

`SPEC.md`'s "next" table has carried **Day-10 B1 and B3** for nine sessions with nobody looking. Check
every such table and list in the in-scope documents: **what is recorded as pending that no review has
touched?** Report age in sessions where you can tell.

### Do not fix anything

The audit produces the list. **Each fix is its own decision**, and some "unverified" claims are fine
as prose. The exception is spec §5's exit criterion: anything **false** in the MetaTrader spec gets
raised first, with a proposed correction, and the owner rules.

---

## What today is NOT

- **No feature work, no refactor, no new tests** — except a throwaway scratch migration for §1, which
  is not committed.
- **No fixes from the audit**, beyond proposing them.
- **No touching `data/`.** §1 uses a scratch database, and `HAMRAH_DATA_ROOT` exists so that it can.
- **Nothing else from `PHASE5_BEFORE_MT5_SPEC.md`.** §3 through §10 all have gates and none of them are
  open today.

## The sequence

1. Read. **Answer §1 before planning §2** — it decides whether phase 5 has a five-hour prerequisite in
   it.
2. Report §1's answer, with the SQLite version and the enforcement result, and **stop for the owner**
   if it landed on "rejected" or "not enforced".
3. Plan §2 in plan mode: which documents, in what order, time-boxed.
4. Run **`scope-warden`**. Binding. Tell it §1 is ten minutes and uncuttable, and that §2 is a reading
   task whose value is in the order it reads, not in finishing.
5. Show the plan and wait.
6. Audit. Write the findings to **`CLAIMS_AUDIT.md`** — one row per claim: document, quotation,
   verdict, and the file and symbol that verifies it or the note that nothing does.
7. Commit the audit document and §1's decision. Nothing else.
8. Hand the owner the list, with the MetaTrader spec's findings first and the stale-item findings
   separately.

## Done means

It is known — not assumed — whether the MetaTrader phase needs a table rebuild before it starts. And
every claim the next phase will be built on has been followed to the thing that makes it true, or
marked as one that nothing does.

---

## On premises

Verified on 2026-09-16: `PHASE2_MT5_FILL_SPEC.md` Amendment 1 contains the `plan_source` DDL as quoted
in §1; `SPEC.md`'s "next" table carries the Day-10 B1/B3 row; migrations are numbered, append-only, and
applied in a transaction by `server/db/migrate.ts`; `PRAGMA foreign_keys = ON` is set per connection in
`connection.ts` and **is a no-op inside a transaction** — which matters if §1's answer sends anyone
toward a rebuild.

Not verified: the SQLite version `better-sqlite3` ships in this repo — §1 reports it; whether
`DAY10_PUNCH_LIST.md` still describes B1 and B3 the way `SPEC.md`'s table implies; and how many claims
the in-scope documents actually contain, which is why §2 is time-boxed rather than sized.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
