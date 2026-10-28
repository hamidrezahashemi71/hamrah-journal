# Phase 5 — everything between day 14 and MetaTrader

> Written 2026-09-17, while 14g is in flight. It gathers every item that was deferred with a reason,
> gives each one its gate, and says what must be true before the MetaTrader phase starts.

---

## 0. What kind of phase this is

**Phase 5 is mostly not building.** It verifies, uses, and decides. Three of its ten items produce no
code at all, and two of the largest are the owner's time rather than the agent's.

That matters because the temptation in a phase like this is to fill it with features. Every item below
names the evidence it is waiting for. **An item with no gate can start now; an item with a gate does
not start until that gate opens**, and "it would be quick" is not a gate.

The standing constraints are unchanged and live where they already live — the advisory-only rule,
read-only MT5 included, in `SPEC.md` §2 (its one home, D-228; `PHASE2_MT5_FILL_SPEC.md` §4 specifies its
enforcement), the §7 rules and the ⚠ banners in `ARCHITECTURE.md` (indexed at its top, six since day 18). **Nothing is
restated here**; a second copy is the defect this project keeps finding.

---

## 1. The SQLite question — 10 minutes, and it may reorder the phase

**Status: answered 2026-09-17 (day 15), on SQLite 3.53.4. The MetaTrader phase needs no `cards`
rebuild for `plan_source`.**

The question as first set asked whether
`ALTER TABLE cards ADD COLUMN plan_source TEXT CHECK (plan_source IS NULL OR kind = 'PLAN')` would be
accepted and enforced. It started from a false premise. **`plan_source` has existed since migration
0002**, and 0003 carries a CHECK stricter than Amendment 1's
(`plan_source IS NULL OR (kind = 'PLAN' AND plan_source IN ('PENDING_ORDER','OPEN_POSITION'))`).
Against a scratch database built by the real migrations:

| question | answer |
|---|---|
| does Amendment 1's DDL run? | **no.** `duplicate column name: plan_source`, and its bare `CHECK` line is a syntax error. Amendment 1 is corrected |
| is the existing CHECK enforced? | **yes.** It refuses a non-null value on `#note` and `#analysis`, an `UPDATE` setting it on a `#note`, and an `UPDATE` changing a sourced `#plan`'s kind (`sqlite-add-column-check.integration.test.ts`, *"the existing plan_source CHECK"*). It also refuses a value outside the two, and a value on a `#trade` (`acceptance.integration.test.ts`) |
| could `ADD COLUMN` have added a CHECK that names `kind`? | **yes, on 3.53.4.** It is accepted, enforced on insert and update, and tested against existing rows at `ADD` time |

For the last row: SQLite's documentation (lang_altertable.html) says a CHECK on an added column is
tested against every existing row, and `ADD COLUMN` fails if one fails. **It does not say either way
whether that CHECK may reference another column.** That part is observed behaviour, not documented
behaviour, so it is held by a test rather than by this paragraph:
`server/db/sqlite-add-column-check.integration.test.ts`, which goes red if a future SQLite changes it.

So the belief that "SQLite cannot add a kind-conditional CHECK by `ALTER`" is **false on this
version**. It justified 0002's rebuild and is `CLAIMS_AUDIT.md` finding #1. §8 is re-read in that light.

## 2. The claims audit

**Gate: none. Can run in parallel with the owner's journalling — it touches no code and no data.**

This project has found **four** documents asserting something that nothing verified: Part 5 and
Amendment 1 that were never on disk, a float guard claimed to exist that did not, a "one-liner" that
was the cascade trap, and a §16 cited as a column list that was two paragraphs of argument. Each cost
hours. The audit finds the rest before the MetaTrader phase is built on one.

### Scope, deliberately bounded

| in | out |
|---|---|
| `SPEC.md`, `CLAUDE.md` | `ARCHITECTURE.md`'s decision log — it records what was decided, not claims to act on |
| `ARCHITECTURE.md` §7 and both ⚠ banners | the `PROMPT_DAY*.md` briefs — spent, and their premises were checked at the time |
| every `PHASE*_SPEC.md` and Amendment | |
| every `ADDENDUM_*.md`, `DECISIONS_after_11d.md` | |
| `TRADING_MATH_AUDIT_AND_PLACEMENT.md` | |

### What counts as a claim

Anything of the form *"X is enforced"*, *"a test proves X"*, *"this cannot happen"*, *"X is
guaranteed"*, *"there are N of Y"*, *"file Z does W"*.

For each: **name the thing that makes it true, or mark it unverified.** Three verdicts, no fourth:

- **verified** — name the test or the code, by file and symbol
- **unverified** — the claim may be true; nothing holds it there
- **false** — the repo says otherwise

### And the other direction, which is how this was noticed

`SPEC.md`'s "next" table has carried **Day-10 B1 and B3** for nine sessions and it appeared in no
review anyone ran. So the audit also asks: **what does a document say is pending that no one has
looked at?** A stale item in a live table is the same defect wearing the opposite face.

*(The audit found the opposite of this paragraph's premise: B1 and B3 were done on 12a, and only the
row was stale. See §3 and `CLAIMS_AUDIT.md` D.)*

### It does not fix anything

The audit produces a list with verdicts. **Fixing is a separate decision per item**, because some
"unverified" claims are fine as prose and some need a test written, and that is a judgement the owner
makes.

Time-box it. If the list is long, the top of it is worth more than the bottom of it complete.

## 3. *(Removed 2026-09-17, day 15b)*

This budgeted ~2.5 hours for Day-10 B1 and B3. **Both were done on 12a** (`7e9310c`, D-147, D-148), and
it was written from `SPEC.md`'s stale "next" row (`CLAIMS_AUDIT.md` D). The heading stays so that §4–§11
keep the numbers other documents cite.

## 4. `SPEC.md` §9 — one full day, timed

**Gate: none, except that it needs a trading day. This is the owner's time, not the agent's, so it
does not queue behind any build.**

Write one complete trading day — analysis, plan, trade, result, real screenshots — **and time it.**
The test has never been run, and the MetaTrader phase's priorities are reasoned from a guess about
what the manual flow costs.

**Run it plan-first**, per `PHASE2_MT5_FILL_SPEC.md` Amendment 2 §13.1.1. The days already journalled
were order-first, which fought the tool, so they do not answer this.

Record the number. It is the input to §6 and to the MetaTrader phase's ordering.

## 5. The week

**Gate: 14g finished and its browser pass done.**

Three to seven trading days, plan-first. Not ceremony: §6, §7 and §9 all wait on evidence only this
produces, and the MetaTrader phase's own item order (Amendment 2 §14) was reasoned from a flow that
had not been tried.

**Press the backup button daily until 14d's automatic one has been seen to run at least twice.**

## 6. Motion and skeletons — ~4 hours

**Gate: the week.** D-201 holds the designs; `SPEC.md` records them as approved and unbuilt, cut from
13c by `scope-warden`.

The week says **which loads actually feel slow**, which is the one thing the design cannot say for
itself. Building them now means shaping a skeleton for a load that may not need one.

## 7. The forms audit

**Gate: the week.**

Its original purpose — deciding about React Hook Form — is settled: declined, because all three stated
goals already exist. The audit's remaining value is evidence, and the week produces it: which form is
slow, where a typo got through, where the app objected too late.

An audit run before that evidence is make-work.

## 8. The `cards` rebuild — ~5 hours

**Gate: §1's answer, now in. Deferred: it is not a MetaTrader prerequisite.**

It is the most dangerous migration in this project — `DROP TABLE` with foreign keys on fires an
implicit `DELETE FROM` and cascades — and it now runs against data that cannot be replaced.

**It was listed with three customers. On 2026-09-17 (day 15, SQLite 3.53.4) two of them turned out
not to need it:**

| customer | needs the rebuild? | evidence |
|---|---|---|
| `plan_source` and its CHECK | **no — already built** | in the table since 0002, with the CHECK enforced (§1) |
| `risk_amount_minor` and its CHECKs (D-134, `DECISIONS_after_11d.md` §2) | **no — `ADD COLUMN` does it** | `sqlite-add-column-check.integration.test.ts`: the column goes in with a kind-conditional CHECK, and D-134's `(risk_input_mode IS NULL) = (risk_pct_bp IS NULL)` can be attached to it. Both are enforced on insert and update |
| the result→trade link | **yes, as far as is known** | it relaxes an *existing* CHECK (`from_plan_card_id IS NULL OR kind = 'TRADE'`), and no `ALTER` form changes or drops one (lang_altertable.html). Not probed on day 15. **Its customer is Net R** — see below |

**One condition goes with `risk_amount_minor`, whichever path it takes.** `ADD COLUMN` tests its CHECK
against every existing row. D-134 records that a partial `PATCH` can already store a risk mode with no
risk, and the test shows one such row makes the `ADD` fail (the runner rolls back and the server does
not start). A rebuild's copy under the same CHECK fails the same way. **Count the violations in the
real journal first**, as D-134 already says.

### One reason, one customer, and a dated gate — ruled 2026-09-17 (day 15b, D-230)

The rebuild is not waiting for a reason. **Net R needs the result→trade pairing.** Net R per trade is
`(gross − costs) ÷ initial risk`, and the initial risk is on the `#trade`. A `#result` links to nothing
today: `resultKind.linkedFrom` is `null`, and `settles` is a declaration, not a link. So Net R cannot be
computed for any trade until a result can reach its trade (`CLAIMS_AUDIT.md` B.1,
`TRADING_MATH_AUDIT_AND_PLACEMENT.md` §4.2).

**Gate: when the MetaTrader phase builds the cost columns** (commission and swap stored separately).
That is the first day Net R has all its inputs apart from the link. It is not a prerequisite for the
MetaTrader phase to *start*, and it is not built before that gate.

*Question to answer before the gate opens, not today:* is there a cheaper pairing? The fill knows which
deal closed which position, so a `#result` filled from a closing deal may be able to record its trade
at fill time (for example through the position identifier both carry) without relaxing any `cards`
CHECK. If it can, the rebuild loses its last customer.

*For the gate, not for now (owner, 2026-09-17):* **the link is many-to-one.** A partially closed trade
has two `#result` cards, one per closing deal (`PHASE2_MT5_FILL_SPEC.md` §7.3). Its R has to be computed
from **both** results against **one** initial risk. So the pairing must let several results reach one
trade, not just one. That makes the demand slightly stronger than "Net R needs it". Whichever pairing
is chosen must handle it. Not solved here.

So the rebuild is left with one known customer, and **whenever it happens it carries every CHECK change
foreseeable at that time**. Doing the cascade trap twice is still the outcome this entry exists to
prevent. What it no longer does is hold `risk_amount_minor` hostage.

Prerequisites, whichever way §1 lands: 14d's automatic backups running, and a verified restore.

## 9. The adjustment card

**Gate: an actual deposit or withdrawal.**

`ADDENDUM_balance_and_adjustments.md` §6 already shrank this. The first real drift was **costs**, not
transfers — and costs belong to the trade that incurred them, filled from the deal in the MetaTrader
phase, not to an adjustment card.

So what is left is deposits, withdrawals and genuine reconciliation: rarer, smaller, and with no
proven shape until one happens.

## 10. Purge

**Gate: whether 14g landed its §6.**

If it did, this is closed. If it did not, the rule stays written in `PROMPT_DAY14D.md` §6 — purge only
what is older than the oldest kept backup — and waits for `data/` to be large enough to matter.

---

## 11. Three open items, each with a gate — set 2026-09-17 (day 15b)

Found by the claims audit (`CLAIMS_AUDIT.md` D) with no gate anywhere. An item with a gate is a queue
entry; an item without one is a worry. None of them is an exit criterion.

| item | open since | gate |
|---|---|---|
| **The margin warning** — `accounts.leverage` and "this size needs more margin than the account has" (`SPEC.md` 11d, 11e B6) | 11d | **the week.** It is a risk figure, and the week says whether a margin question ever came up in practice |
| **The `App.tsx` literal-text remainder** — the not-found screen and the tab title (D-167). `App.tsx` is the one file on `LITERAL_ALLOWLIST` (`client/app/locale/literal-rule.ts`) | 12b-3 | **none: it goes into the next session that touches `App.tsx`**, not a session of its own. Emptying the allow-list is part of the job |
| **The streak read-out** on the risk field (`TRADING_MATH_AUDIT_AND_PLACEMENT.md` §4.1, Part 5) | 2026-09-16 | **the statistics phase**, built on §3.4's corrected figures, not the original ones |

---

## Exit criteria — what must be true before the MetaTrader phase starts

1. **§1 answered**, with the enforcement question settled and the decision written.
2. **§8 done, or explicitly not needed** because of §1.
3. **§9 run once**, plan-first, with the number recorded.
4. **§5: at least three trading days**, plan-first.
5. **§2 done**, and any claim it marked *false* in `PHASE2_MT5_FILL_SPEC.md` or its amendments fixed
   — that file is what the next phase is built from, and the audit exists because this project has
   built on a false premise four times.
6. **14d's automatic backup seen to run**, and one restore walked end to end.

**§6, §7, §9's adjustment card, §10 and §11 are not exit criteria** (§3 was removed). They can follow the MetaTrader
phase without loss. If the week produces a reason to promote one, promote it with the reason written
down.

---

## Order

```
now          §1  (10 min)  ──  §2 (claims audit)  ──  §4 and §5 in parallel, owner's time
                │
                └── if rejected → §8 before MetaTrader
after week   §6, §7, §11's margin warning
conditional  §9, §10, §11's other two
```

`PROMPT_DAY15.md` is the first session against this spec: §1 and §2. `PROMPT_DAY15B.md` applies §2's
findings (exit criterion 5).
