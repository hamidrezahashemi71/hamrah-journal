# Day 11e — the warnings, and three things that have been waiting

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. `7841877` is committed. 803 unit · 252 integration · 55 e2e.
The owner ran the browser pass on 11d and **every item passed**, including the double-click fix.

The app now records the truth. **11e is where it starts having an opinion** — plus three items that
have been carried for several sessions and should stop being carried.

---

## Read

1. `CLAUDE.md`, `ARCHITECTURE.md` (through D-136, both standing banners, §7 and its new rule)
2. **`DECISIONS_after_11d.md`** §2 and §3 — the risk-storage ruling and the three loose ends. §1 and
   §4 are done; §2 and §3 are today.
3. `PHASE2_PLAN_CARD_SPEC.md` Part 1 §6 (warnings), Part 2 §10–§11
4. `DAY10_PUNCH_LIST.md` — items **B1** and **B3**
5. `SPEC.md` §2, §8, §9

If `design:accessibility-review` and `design:ux-copy` now load, use them — accessibility for B1/B3,
ux-copy for every warning string. If they still do not, say so in the report and use `ui-ux-pro-max`;
do not spend time on the install.

---

# Part A — remove the paste race. Do not hunt it.

An e2e run saw two quickly-pasted screenshots swap order once. The owner could not reproduce it by
hand, and that proves nothing: a race that fires one run in ten is invisible in five minutes of
clicking.

**So do not try to reproduce it. Remove the possibility.**

The order is knowable without any race: **the client knows the paste order**, because it is the thing
that received the pastes. If the client sends an explicit index with each image and the server
stores exactly that, there is nothing left to race — no `MAX(sort_index)+1` read that two concurrent
inserts can both win, and no dependence on which upload response returns first.

Write the test that would have caught it: two uploads dispatched without awaiting the first, asserted
in paste order. Prove it the §7 way — restore the old assignment, watch it go red **for that reason**
(it may need several runs, which is itself the evidence that the old design was untestable).

This is first because it is the only item today that can silently corrupt his journal. Two
screenshots of one setup in the wrong order is a record that reads backwards forever, with nothing
on screen to show it.

---

# Part B — the warnings

This is the feature he asked for before any of the rest of phase 2. It arrives last on purpose:
warning about numbers the app was displaying incorrectly would have been worse than silence.

## B1. Warnings never block a save. Ever.

The journal records what he did, **including what he should not have done**. A warning that refuses
a save destroys the only record of the trades most worth reviewing later.

## B2. Warn on a `#plan`. Mark on a `#trade`.

| | | |
|---|---|---|
| `#plan` | **a warning** | it is advice, before the fact, while he can still change the number |
| `#trade` | **a neutral mark** | it is a fact about what he did. A red alarm on a finished trade is scolding, not helping — and the later statistics phase needs something countable, not something shouty |

Same computation, different tone. Get the tone right: `design:ux-copy` if it loads.

## B3. Two thresholds, per account, stored on `accounts`

```sql
ALTER TABLE accounts ADD COLUMN risk_pct_max_bp INTEGER;   -- NULL = no warning
ALTER TABLE accounts ADD COLUMN rr_min_bp       INTEGER;   -- NULL = no warning
```

Plain nullable columns on `accounts` — **`ALTER TABLE` only, no rebuild, no cascade path.** The
deferred `cards` items in `DECISIONS_after_11d.md` §2 stay deferred; do not open that rebuild today.

Per account, not global: a prop account's rules are not a demo account's. This is the owner's own
`COMPLIANCE_ENGINE_SPEC.md` reasoning for `RISK_PCT_MAX`.

Seed his account with `100` bp (1.00%) and an R:R floor of `2.00`, editable in the accounts dialog.

**Which threshold actually matters, from his own data:** in his Alpari export, **1 of 27** trades
exceeded 1% risk, while **20 of 25** had R:R below 2. The risk warning will almost never fire; the
R:R warning will fire constantly. That is the real finding, and it means the R:R copy has to be
worth reading the twentieth time — not an alarm, a number he can act on.

## B4. The warning is computed, never stored

A function of the row plus the account's thresholds. D-003, again.

**Evaluate risk percent against `balance_at_plan_minor`, not the live balance.** A plan made at
$10,000 must not start or stop warning because the account later reached $12,000 — the warning
describes a decision he made at a moment, and that column exists for exactly this. This is the first
thing that has ever read it; confirm it is populated on older rows and say what you find.

## B5. Where it appears

Inline, next to the number it is about, updating as he types. Not a modal, not a toast, not a banner
at the top of the form. His eyes are on the field; the warning belongs there.

Two different facts get two warnings — that is not duplication.

## B6. Optional, and the first thing to cut: the size the account cannot open

A 1.00 stop on gold computes ~0.99 lot on a $10,000 account: roughly $435,000 notional. He hit this
during the browser pass. The app currently tells him a size he cannot place.

Making it computable needs one more column — `accounts.leverage` — and one formula: required margin
= notional ÷ leverage. Then the calculator can say *"this size needs more margin than the account
has"*, which is a different statement from a risk warning and just as useful.

**This is margin, not risk.** If the day will not hold, cut this and keep it for later.

---

# Part C — two things that have been carried too long

## C1. Day 10's B1 and B3 keyboard fixes

`DAY10_PUNCH_LIST.md`, Bucket B. Day 10 called them *"keyboard paths that are currently broken, not
merely imperfect"*, pushed them to day 11, and five sessions have passed them along. 11d then added a
clickable card surface on top of them, so the mouse story is now well ahead of the keyboard story.

B1 is the tablist contract; B3 is focus breaking on the last press of a reorder sequence. Both are at
file:line in the punch list.

## C2. A guard for the ~250-line rule

Four files are over it — `cards.ts`, `recompute.ts`, `RiskFields.tsx`, `CardFormFrame.tsx` — and all
were over before 11d. Maintainability is `CLAUDE.md`'s **first** priority, and a rule nothing enforces
is a comment.

**Build the guard, not a cleanup pass.** The guard carries an explicit grandfathered list of the
files currently over the limit, and:

- a new file over the limit fails the build
- a grandfathered file that grows further fails the build
- **the list may only shrink** — removing an entry is allowed, adding one is not

That makes it a ratchet: the debt can only go down, nobody has to stop and refactor four files today,
and the rule becomes real from this commit onward. Record it as a decision with that reasoning.

---

## Scope

Part A ~1.5 h · Part B ~5 h · Part C ~3.5 h. That is over a day.

**Order of cutting**, and give this to `scope-warden` directly:

1. Never cut Part A — it is the only data-correctness item.
2. B6 is the first cut inside Part B.
3. C2 before C1 if one must go — the guard prevents new debt, while B1/B3 have already waited five
   sessions and can wait one more. Say so explicitly rather than letting them slide silently again.

## What today is NOT

- **No statistics across cards.** After today the app can mark a trade that broke a rule. Counting
  how often, and comparing plan to trade, is a later phase with its own trigger. `SPEC.md` §2.
- **No MetaTrader.** No `cards` rebuild. No ordering repair.

## The sequence

1. Read. 2. Plan in plan mode, hours per item, arithmetic checked. 3. `scope-warden`, binding, with
the cutting order above. 4. Show the plan and wait. 5. Build A → B → C. 6. `data-integrity-reviewer`
— Part A is an ordering path and Part B adds columns, so it is required; it has failed two builds
that `pnpm verify` passed. 7. `pnpm verify` and `pnpm test:smoke` green. 8. Decisions to
`ARCHITECTURE.md`. Commit. 9. Hand the owner a browser list.

## Done means

Two screenshots pasted quickly are in paste order, provably and not by luck. A plan whose R:R is
below 2 says so, beside the R:R, while he can still change it — and saves anyway if he wants it to.
A file that grows past 250 lines fails the build.

---

## On premises

Verified: the 11d and 11c″ reports, and the owner's browser pass. Not verified: the current image
upload path and where `sort_index` is assigned, whether `balance_at_plan_minor` is populated on rows
written before it existed, and the exact contents of punch-list B1 and B3. If anything here does not
match the repo, the repo is right — say so rather than working around it.

Start by reading.
