# Day 15b — apply the audit

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **phase 5**. Day 15 is committed as `9828235`: §1 answered, the probe is a test, and
`CLAIMS_AUDIT.md` exists.

**This session writes documents, not features.** It applies what the audit found, in the order of what
the MetaTrader phase is about to be built on. About 4–5 hours.

`PHASE5_BEFORE_MT5_SPEC.md` §5 makes this an exit criterion: anything the audit marked **false** in
`PHASE2_MT5_FILL_SPEC.md` is fixed before that phase starts. That is what today is.

---

## Read

1. `CLAIMS_AUDIT.md` — your own findings
2. `PHASE2_MT5_FILL_SPEC.md` and both amendments
3. `TRADING_MATH_AUDIT_AND_PLACEMENT.md`
4. `SPEC.md`, `CLAUDE.md`, `ARCHITECTURE.md` §7

---

## 1. Amendment 2 §13.1.1 — it was written and never reached the repo

**This is the owner's error, and it is the first audit instance repeated exactly.** The text below was
written, shown, and committed over — `c00d5b7`'s message says "plan-first correction" and its body has
none. Instance 1 was *"Part 5 and Amendment 1 were never on disk."* Same failure, same author, seven
weeks later.

**The answer to your question is: the week follows PLAN-FIRST.** Insert this verbatim after §13.1 in
`PHASE2_MT5_FILL_SPEC.md`:

---

### 13.1.1 Until it is built, that order is BACKWARDS — and nothing in the repo said so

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

---

Then confirm `PHASE5_BEFORE_MT5_SPEC.md` §4's citation resolves. **Add "the referenced section exists"
to the audit's method** — a citation to a section that is not there is its own verdict, and this one
survived a commit.

## 2. The three false claims in the MetaTrader spec — all accepted

| finding | ruling |
|---|---|
| §4 cites *"CLAUDE.md's advisory-only rule"*; no such rule exists. Same wrong citation in `PLAN_CARD:154` and `PHASE5 §0` | **Accepted.** Cite `SPEC.md`'s 14b note (D-207) — and see below |
| §6 says *"the three hand-seeded rows"*; 0002 seeds one (XAUUSD) | **Accepted.** "the one seeded row" |
| §1.1 of the trading-math document says the code uses ticks; it works per price unit | **Accepted** |

### On the advisory-only citation, one thing louder than the fix

**The single most important constraint in this project was cited from three places to a rule that does
not exist.** The *behaviour* is safe — the read-only guard test enforces it — so this is a
documentation defect, not a hole. But a load-bearing constraint with no home is how a constraint gets
softened by someone who goes looking for it and finds nothing.

So: **give it one canonical home and make every other mention point there**, rather than repeating the
rule in a fourth place. Record which home you chose. Add it to `CLAIMS_AUDIT.md` as its own entry —
"a load-bearing rule with no stated home" is a distinct finding from "a wrong citation".

## 3. The three unstated reliances — record them, they change the phase's cost

These are not falsehoods; they are things the spec assumes and never says. Each goes into the spec
where the assumption is made.

1. **The connector never calls `orders_get` or `positions_get`.** So §14's first item — the `#plan`
   fill, which Amendment 2 §13.1 calls the highest-value thing in the phase — is **new code, not a
   port.** §3 says *"don't write the connector — port it"*; that instruction does not cover this item.
   **Say so in §3 and in §14**, and note that the phase's estimate was made on the porting assumption.
2. **The connector reads none of the `symbol_info` fields §6 lists**, and converting a tick value into
   the per-price-unit column probably needs `trade_tick_size`. Write what is actually needed, and mark
   the conversion as **unverified against a live terminal** — it is arithmetic on broker data and
   getting it wrong sizes positions wrongly.
3. **§7's one-ticket-one-card index predates soft delete.** §4 below.

## 4. The ticket index versus soft delete — decide it now, in the spec

A soft-deleted card keeps its ticket, so the unique index would refuse to fill that deal into a new
card. **He deletes a card by mistake, and the deal it came from can never be recorded again.**

**Ruling: uniqueness holds among cards that are not deleted.** A deleted card is not in the journal;
its ticket is free. That is what 14e's filter rule already says about every other query
(`PHASE5`/14e §2) and this is the same question in an index.

**And the consequence that must be written down with it:** if the ticket has since been filled into a
new card, **restoring the old one must be refused, with the reason named** — not silently allowed to
create two cards holding one ticket. That refusal is new behaviour in 14e's restore path; specify it
in the MetaTrader spec and note that it lands with the fill, not before.

## 5. Net R needs the result→trade link — so §8 has a live customer after all

Your finding that §4.2's *"through the 11c link"* is false is correct: `resultKind.linkedFrom` is
`null`, so a `#result` links to nothing and cannot reach its trade's initial risk.

**Draw the consequence the finding implies.** `PHASE5_BEFORE_MT5_SPEC.md` §8 now lists the
result→trade link as the one remaining reason for a `cards` rebuild — and records that it has no
demand. **Net R is demand.** Net R per trade is uncomputable without the pairing.

So update §8: the rebuild has **one reason and one customer**, and that customer arrives with the
MetaTrader phase's cost columns. It is no longer a rebuild waiting for a reason; it is a rebuild with
a dated one. **Do not build it today** — record the gate as "when cost columns are built".

Check whether a cheaper pairing exists before that gate opens — the fill knows which deal closed which
position, so the link may be writable at fill time without a schema change to `cards`. Note the
question; do not answer it today.

## 6. The trading math — the streak table, and the direction of the error

**Accepted, and this one matters more than its size.** The figures came from `ln(N) / −ln(1−p)`, which
is the leading term of an approximation, not the expected value. Your exact figures are **0.4–0.9
higher** — 7.9 rather than 7.2 at a 40% win rate over 100 trades.

> **The approximation understated the streak.** Of the two directions to be wrong about a drawdown,
> this is the wrong one.

Replace the table with the exact values. **Record the method** — exact recurrence or simulation with
its seed and trial count — so the numbers are reproducible rather than trusted. Add one line saying
the previous figures were low and by how much; a corrected table with no note is a table someone
compares against their memory and doubts.

The other corrections stand: the stale Part 2 row, the wrong cross-reference, and §1.1's ticks. That
drawdown, break-even, Kelly and the confidence intervals all check out is worth recording explicitly —
**"checked and correct" is a finding too**, and without it the next reader re-derives them.

## 7. `SPEC.md` housekeeping — three stale records

1. **The "next" table's Day-10 B1/B3 row.** They were closed on 12a (`7e9310c`, D-147/D-148). Remove
   the row. **`PHASE5_BEFORE_MT5_SPEC.md` §3 budgets 2.5 hours for finished work — delete §3.**
2. **The session log stops at 14b.** Bring it to 15.
3. **Motion and skeletons** are "no trigger" in `SPEC.md` and "gate: the week" in `PHASE5` §6. **The
   gate is the week.** Make `SPEC.md` agree.

**And name the class in `CLAIMS_AUDIT.md`:** the Day-10 row is not a forgotten item, it is **a stale
record that made finished work look pending** — the mirror of the audit's main class, and it cost a
2.5-hour line in a phase spec. Both directions belong in the same list.

## 8. The `.sql` banner is over-broad — correct it rather than work around it

You asked whether to stop the logon server or waive the banner for one comment line. **Neither.**

The hazard from 11b is `node --watch` re-running migrations on save. **The logon server does not run
under `--watch`** — `scripts/journal-server.cmd` runs the built server — and an applied migration's
file is never re-read: the runner records filenames. Editing 0002's header is inert.

> **The banner states a rule wider than its reason.** Narrow it: *before editing any `.sql` file
> **while `pnpm dev` is running***.

Then make the annotation with the server up. Record the banner change as a decision — it is the same
class the audit is for, in a rule rather than a claim.

## 9. The three genuinely open items get gates, not a backlog

- **The margin warning** (open since 11d) — gate: **the week.** It is a risk figure and the week says
  whether he ever hit a margin question in practice.
- **The `App.tsx` literal-text remainder** (since 12b-3) — gate: none. It is small and it is the
  literal-text guard's own shrink-only allow-list. **Put it in the next session that touches
  `App.tsx`**, not its own.
- **The streak read-out** — gate: the statistics phase, with §6's corrected figures.

Write them into `PHASE5_BEFORE_MT5_SPEC.md` with those gates. An item with a gate is a queue entry; an
item without one is a worry.

## 10. Commit what the audit cites

`TRADING_MATH_AUDIT_AND_PLACEMENT.md` is cited by `CLAIMS_AUDIT.md` **and is uncommitted.** An audit
whose evidence is not in the repository is an audit that can disappear. Commit it, the addenda, and the
prompt files.

`shared/risk.ts`: `git diff --ignore-cr-at-eol` it; if empty, `git checkout` it. If it comes back,
`.gitattributes` does not cover `.ts` and should.

---

## The five banners, not two

Every brief the owner has written for weeks says *"both ⚠ banners"*. `ARCHITECTURE.md` has **five.**
You picked the two above §6 plus §7's rules, which was the right reading of a wrong instruction.

**Add a one-line index of all five to `ARCHITECTURE.md`'s top**, naming each and where it sits, so the
next brief can name the one it means. Then the phrase stops being repeated.

## What today is NOT

- **No feature work, no migration, no schema change.** Documents and one banner edit.
- **No `cards` rebuild.** §5 gives it a gate; it does not open today.
- **No finishing the audit's remainder.** The addenda, most of `ARCHITECTURE.md` §7, the other phase
  specs, `CLAUDE.md`'s UX rules and the three e2e flows stay listed in `CLAIMS_AUDIT.md` as
  unaudited. **Say so plainly in the audit rather than letting the list look complete.**

## The sequence

1. Read `CLAIMS_AUDIT.md` first — it is today's input.
2. Plan in plan mode. **About 4–5 hours.**
3. Run **`scope-warden`**. Binding. §1, §2 and §4 are the exit criteria for the MetaTrader phase and
   are not cuttable.
4. Show the plan and wait.
5. Apply: §1 → §2 → §3 → §4 → §5 → §6 → §7 → §8 → §9 → §10.
6. `pnpm verify` green. No test should change — if one does, something in §4 or §6 was more than a
   document edit and needs saying.
7. Commit.
8. Tell the owner, in one list, what the MetaTrader phase now costs that it did not before §3.

## Done means

The document the next phase is built from says only true things, and the two that were false about its
own cost — the plan fill being new code, and the ticket index versus soft delete — are decided rather
than discovered mid-build.

---

## On premises

Verified by the owner on 2026-09-17 against the official SQLite documentation: `ADD COLUMN` accepts a
CHECK, and *"the added constraints are tested against all preexisting rows in the table and the ADD
COLUMN fails if any constraint fails"* — which matches day 15's probe. The documentation's restriction
list does not mention cross-column references either way, which is why day 15's test earns its place.

Not verified: whether `PHASE2_MT5_FILL_SPEC.md` on disk currently contains §13.1.1 at all — §1 assumes
it does not, on the strength of your report. **Check before inserting**, and if it is there, say so:
that would mean the file and the commit disagree, which is a different and worse problem.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
