# Addendum — the screen and the row must agree, and D-120's decision

**Written:** 2026-09-13 · **Owner:** Hamidreza Hashemi
**Applies to:** 11d and everything after · **Companion to:** `PHASE2_PLAN_CARD_SPEC.md`

---

## 1. Four defects, one sentence

| | what the screen said | what the row held |
|---|---|---|
| **D-101** | `SHORT`, `2.00%` | nothing — discarded on the way out |
| **Symbol** (fixed 11c″) | `XAUUSD` | nothing — reopened as "—" |
| **D-120** (open) | `Long`, `1.00` | nothing |
| **Reviewer, 11c″** | risk line blank | `1.00%` |

**The form and the record are two representations of the same thing, and nothing checks that they
agree.** Three of the four leak from screen to row; the fourth leaks the other way, which is worse
because there is nothing on screen to notice.

This is the same family as `ARCHITECTURE.md`'s absence-as-a-legal-value note, seen from one step
back. Four instances in three sessions.

## 2. The test that closes it

The round-trip spec asserts **what I typed comes back**. It cannot see any of the four above, because
in each case the field in question was never typed.

The missing assertion is stronger and is its natural completion:

> **After a save, every field the form displayed equals the field the row holds — including the
> fields the human never touched.**

Read the rendered form's complete state at the moment of save, read the persisted row back, and
compare the whole set. Any field that is shown but not stored, or stored but not shown, fails.

That single assertion would have caught the symbol bug, D-120, and the reviewer's serious finding,
without any of them being anticipated. Build it in 11d, before the interaction work, and prove it the
§7 way — put the symbol bug back, watch it go red, revert.

## 3. D-120 — decided, and it needs no new design

The report calls this deferred "because fixing it needs design decisions". It does not. The rule was
already settled when the Symbol box was fixed in 11c″; D-120 is that same rule applied to two more
fields.

**The rule, for Symbol, Direction and Risk %, identically:**

| state | what shows | what saves |
|---|---|---|
| **no position field set** | unset — no direction selected, Risk % blank, Symbol "—" | nothing |
| **any position field set** | the defaults appear: `XAUUSD`, `LONG`, `1.00%` | exactly what is shown |

The moment entry, stop, target or volume takes a value, all three snap to their defaults **and are
recorded**. Before that moment they are not merely unsaved — they are not shown either.

An unset toggle looks unusual for about one second, and that is the point: it is honest. A toggle
sitting on `Long` for a plan that has no position is the app asserting something the trader never
said, in the one document whose entire purpose is recording what he said.

This makes three fields behave by one rule instead of three, which is also the cheapest version.

## 4. Two smaller notes

**Backup before migrate, not after.** 0004 applied itself on startup before the backup was taken. No
harm — it is an index, and the five counts verified unchanged. But the ordering is the habit that
matters, and the next rebuild will not be an index.

**`pnpm verify` green is not a review.** `data-integrity-reviewer` has now failed a build that
`pnpm verify` passed, twice in a row, each time on a money or risk path. The reviewer is not a
formality at the end of the session; it is the second of two independent checks, and it is the one
that finds things.
