# Day 14 — the three that need nothing, before the first real week

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Phase 4 is closed at `3b8a381`: the 600px column, both themes,
the toolbar preferences, the styled controls, and the launch chain. **Motion (§5) and skeletons (§4)
were cut by `scope-warden` and are not built** — they are recorded in `SPEC.md` as approved, with the
designs in D-201, and they stay unbuilt today too.

**This is the last building session before the owner uses the app for a week.** It exists because
three items from `TRADING_MATH_AUDIT_AND_PLACEMENT.md` protect the account and are active precisely
during that week — so building them after it would mean trading a week without them, and then
building something he still could not say he needed.

Three items, and one guard that protects the same week. Not four features.

---

## Read

1. **`TRADING_MATH_AUDIT_AND_PLACEMENT.md`** — §1.5, §3.1, §3.2, §4.1, §4.3. It is the specification
   for today; the rest of that document is later phases and must not be started.
2. `PHASE2_PLAN_CARD_SPEC.md` Part 1 §6 and Part 2 §9–§11 — the warning and open-plans machinery
   these three extend.
3. `CLAUDE.md`, `ARCHITECTURE.md` — the whole decision log, both banners, §7 and its rules.

## The rule that defines today's scope

> **Nothing in this session reads the outcome of a closed trade.**

Break-even win rate is a function of R:R. Open risk is a function of plans that are still open.
The daily limit is a function of today. **None of them touch history** — which is what keeps this
from quietly becoming the statistics phase, and the statistics phase stays behind its trigger.

And the phase rule, unchanged since 12a:

> **Every existing behavioural test passes unmodified.**

---

## 0. `pnpm db:reset` — first, before anything else

You found this in 13c and recorded it for its own decision. It is that decision, and it comes first,
because **next week is the week the data stops being replaceable.** Until now, losing `data/` cost an
afternoon of test entries. From Monday it costs his journal.

I read the four files rather than take the report's word for it. What is there today:

```
package.json:22        "db:reset": "node server/db/reset.ts"

server/db/reset.ts     fs.rmSync(DB_FILE, -wal, -shm, { force: true })
                       fs.rmSync(MEDIA_ROOT, { recursive: true, force: true })
                       — no guard, no confirmation, no backup first

e2e/reset-journal.ts   const root = e2eRootFrom(process.env)
                       assertPlainDirectory(root)
                       — every refusal is in server/db/e2e-root.ts (D-199)
```

**The asymmetry is the finding.** The safe path already exists, was written three days ago, refuses
`data/` by name — and the destructive path does not use it. Two ways to delete a folder, one of them
checked. That is the same shape as D-003's second source of truth, with a worse consequence.

### What to build

`db:reset` refuses to run against the default data root. **Reuse `server/db/e2e-root.ts`'s refusals
rather than writing a second set** — the point of this item is that one place knows which folders may
be destroyed, not that there are now two careful ones.

- **With nothing set, it refuses and exits non-zero**, naming the folder it would have destroyed and
  saying how to point it elsewhere. It does not delete and then explain.
- If he ever genuinely wants to reset the real journal, the way through is explicit and typed by a
  human. It is never the default and never a flag that fits in muscle memory.
- Prove it the §7 way: **remove the guard, watch the test go red for that reason, restore it.** A
  condition checked once at the gate is not an invariant — rule 3, and this is exactly its case.

### One fact worth writing into the decision

`reset.ts` removes `DB_FILE` and `MEDIA_ROOT`. **It does not touch `BACKUPS_ROOT`** (`data/backups`),
and `takeBackup` copies the media files alongside the rows — so a backup taken before the mistake is
a real recovery, screenshots included. Record that, because it is the difference between "annoying"
and "gone", and it is currently true by accident rather than by statement.

**Do not build automatic backups today.** Name the dependency — recovery rests on him having pressed
the button — and leave it. It is a real gap; it is not this session's.

**Budget: about 30 minutes. It is not cuttable, and it is not the fourth item** — it builds no
feature and changes nothing he sees. It stops one command from deleting the week he is about to
spend.

---

## 1. Break-even win rate, on the plan

`p = 1 / (1 + R)`, from the R:R already on screen. Audit §1.5.

| | |
|---|---|
| **Where** | beside the R:R on `#plan`, and in the calculator |
| **Not on `#trade`** | on a finished trade it is retrospective, and the R:R mark is already there. A second derived figure on a completed trade is noise |
| **Derived, never stored** | D-003, like everything else of this kind |
| **No R:R** | no target, or stop at entry → show nothing. Never `100%`, never infinity |
| **Digits** | Latin, both languages. The §2 rule stands |

**It is a before-costs figure**, and the honest form with costs is `(1+c)/(1+R)` — which the app
cannot compute yet, because costs are not stored. So: show the figure plainly and put *"before
costs"* in the field's hint, **once**, not on every render. A caveat repeated on every plan becomes
invisible; a caveat in the hint is read when it matters.

Why it earns its place: it turns an abstract ratio into a question he can answer — *do I win four
times in ten?*

## 2. Total open risk — and one subtlety that decides whether it is true

Audit §3.2. The open-plans query already knows every open plan.

**Sum the money, not the percentages.** Each plan's stored percentage was computed against
`balance_at_plan_minor` — the balance when *that* plan was written. Adding percentages that were
measured against different balances gives a number that is not a percentage of anything.

```
open risk % = ( Σ each plan's money risk ) ÷ current derived balance
```

Money risk per plan is `volume × stop distance × tick value` — a fact about the position, independent
of any balance. Record this in the decision log, and note that the total may not equal the sum of the
per-plan percentages shown on the cards, and why.

| | |
|---|---|
| **Where** | the open-plans strip header, beside the count |
| **And at the decision moment** | on the `#plan` form while he types: *"with your two open plans, this takes you to 2.8%."* |
| **Plans with no position** | contribute nothing — they are not in the strip anyway |

### State the boundary in the label, plainly

This is **risk in open plans**, not total account exposure. A `#trade` already recorded but not yet
closed is real live risk, and the app cannot see it: there is no trade→result link in the schema, so
a trade whose result was never logged is indistinguishable from one that closed.

**Do not invent that link today.** Name the limitation in the label so the figure is not trusted for
more than it measures. An unqualified "total risk" that silently omits open trades is worse than no
figure at all — it is the display-versus-record class, in a new place.

## 3. Daily loss limit

Audit §3.1. The rule that acts at the moment it matters.

```sql
ALTER TABLE accounts ADD COLUMN daily_loss_max_bp INTEGER;   -- NULL = no limit
```

A plain nullable column on `accounts` — **`ALTER TABLE` only, no rebuild, no cascade path**, the same
shape as `risk_pct_max_bp` and `rr_min_bp`. The deferred `cards` items stay deferred.

| | |
|---|---|
| **What counts** | the net of today's `#result` cards — profit minus loss |
| **Against which balance** | the balance at the **start of the day**, derived from every result before today. Not the live balance: a denominator that falls as the day's losses accumulate makes the percentage climb for the wrong reason |
| **Where** | the day view when today approaches or passes it — **and on a new `#plan` form**, which is the moment it can still change what he does |
| **Never blocks a save** | same rule as every other warning. The journal records what he did, including what he should not have done |
| **Past days** | a neutral mark, not a warning — the 11e plan/trade distinction, reused |

Add the field to the account form beside the other two thresholds, with the same empty-means-no-
warning behaviour.

---

## The Farsi

Around eight new strings. Follow `FARSI_COPY_REVIEW.md`'s approved vocabulary and the rulings in it —
in particular R1 (`کنید`), R5 (`لات`), and Latin digits everywhere.

**Produce them as one short list — key, English, Farsi — and stop for the owner's approval before
committing the copy.** Same shape as 12b-2, but eight rows rather than three hundred.

---

## What today is NOT

- **No statistics across cards.** Expectancy, R-distribution, win rate, adherence — all still behind
  `SPEC.md` §2's trigger. The rule at the top of this brief is what keeps that true.
- **No MetaTrader, no cost columns, no Net R.** Its own phase, its own trigger, spec already written.
- **No trade→result link.** §2 names why it is absent; do not add it.
- **No `cards` rebuild.** `DECISIONS_after_11d.md` §2's list waits for a schema change that needs one.
- **No motion, no skeletons.** They were cut from 13c and stay cut. They are polish; a week of real
  use will also say which loads actually feel slow, which is better information than we have now.
- **No automatic backups**, beyond naming the dependency in §0's decision.
- **No fourth item.** If something else from the audit looks small, it is not today.

## The sequence

1. Read the audit's five sections. They are the spec.
2. Plan in plan mode, hours per item. **This should be about 7 hours. If the plan is much larger,
   something has been added that does not belong — check before building.**
3. Run **`scope-warden`**. Binding. Tell it this is the last session before a week of real use, that
   all three items are the point, and that **§0 is 30 minutes and cuttable by nothing** — it is the
   only item here that can lose data rather than fail to prevent a loss.
4. Show the plan and wait.
5. Build: §0 → break-even → open risk → daily limit. Stop at the Farsi list.
6. Run **`data-integrity-reviewer`** — a new column and two derived money figures. It has now failed
   three builds that `pnpm verify` passed.
7. `pnpm verify` and `pnpm test:smoke` green, both directions and both themes, no existing test file
   modified.
8. Append decisions. Commit.
9. Hand him a browser list — and then **hand him `SPEC.md` §9**: write one full trading day, with real
   screenshots, and time it. That test has never been run, and it is what the next phase's decisions
   will be made from.

## Done means

A plan tells him what win rate it needs. The open-plans strip tells him what he already has at risk,
and says honestly what it does not count. The app tells him, before he writes the next plan, how much
he has already lost today. And then he stops building and uses it.

---

## On premises

Verified: `TRADING_MATH_AUDIT_AND_PLACEMENT.md` as written, and that `accounts` already carries two
nullable threshold columns added the same way. Not verified: the exact shape of the open-plans query
today, and where the per-plan money risk is computed.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
