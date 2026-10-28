# Decisions after 11d — double-click, risk storage, and three loose ends

**Written:** 2026-09-13 · **Owner:** Hamidreza Hashemi · **For:** 11e and the next schema change

---

## 1. Double-click to select a word must not open the card

Reported as a known limit: *"double-clicking a word to select it opens the card on the first click."*

The drag-select case was handled; this one was not, and it is the more common of the two. He reads
Farsi analysis in these cards every day, and double-clicking a word is how anyone selects one.

**The ruling: the card's prose body is not part of the opening surface.**

Header, metadata row, padding, empty space → open the card. Inside the body text → select text, open
nothing. Add the body to the same `closest()` opt-out the spec already uses for buttons, links and
images, so it is one rule and not a fourth special case.

Rejected alternative: a timer that waits to see whether a second click arrives. It adds latency to
**every** open in exchange for one edge case, and a delay on the most common interaction in the app
is a worse trade than a slightly smaller click target.

---

## 2. `risk_pct_bp` records **intent**, not outcome — and the snap is therefore correct

The new finding — *"money that isn't a whole basis point of the balance can't be stored exactly, e.g.
`150.37` of 10,000"* — reads like a precision bug. It is not, once the column's job is named.

- **Intent** is what he asked for: *"risk 1%"*, *"risk $200"*. That is a decision, so it is recorded.
- **Outcome** is what he actually risks: volume × stop distance × tick value. That is a function of
  recorded facts, so it is derived and displayed, never stored — the same rule as the balance (D-003)
  and as the addendum's *derive what is a function of recorded facts, record what was a decision.*

`risk_pct_bp` is the first. Nobody intends 1.5037%. Snapping an intended figure to the nearest
recordable one loses nothing real, so the snap stands — **but write the reason next to the column**,
because the next person to read `risk_pct_bp` will assume it is the realised risk and will be wrong.

### What the next rebuild carries

Storing money as a percentage of the balance and reading it back is lossy, and if `risk_input_mode`
is `MONEY` the honest column is money. That plus the constraint already deferred:

| | |
|---|---|
| `risk_amount_minor INTEGER` | the intended figure in its own unit when the mode is `MONEY` |
| `CHECK` | `risk_input_mode` set only when the matching value column is set |

**Do not rebuild for these now.** The table-level CHECK needs a full `cards` rebuild — the cascade
path fixed in 11b — and neither item changes what the app currently does. Keep this list, and when
the next schema change arrives for any reason, everything foreseeable goes in once. That is the rule
migration 0002 was written under and it has paid for itself already.

---

## 3. Three loose ends, named so they stop being invisible

**a. Day 10's B1 and B3 were never built.** Day 10's brief called them *"keyboard paths that are
currently broken, not merely imperfect"*, pushed them to day 11, and nobody carried them. B1 is the
tablist contract; B3 is focus breaking on the last press of a reorder sequence. 11d has now added a
clickable card surface on top of them, so the mouse story is further ahead of the keyboard story than
it was. They belong in 11e.

**b. `design:ux-copy` and `design:accessibility-review` are not installed in the build environment.**
They exist — the owner has them elsewhere — but the agent could not load them, so 11d's interaction
work got no accessibility review at all, on the one session that changed keyboard behaviour.
Install the `design` plugin in the build environment before 11e, or the a11y pass keeps being a
substitution.

**c. Four files are past the ~250-line rule** — `cards.ts`, `recompute.ts`, `RiskFields.tsx`,
`CardFormFrame.tsx` — and all were already over before 11d. Maintainability is `CLAUDE.md`'s first
priority, and a rule nothing enforces is a comment. Either a splitting pass in 11e, or a guard test
that fails the build over the limit. Preferably the second, since the first will otherwise be needed
again.

---

## 4. One addition to the §7 rule

The rule says every new guard test is proven by reintroducing its defect and watching it go red.
11d found the gap in it: a draft-restore probe typed `0.07` into a box that already held `0.07`, so
nothing changed and the red run proved nothing.

**A red run counts only when it is verified red for the stated reason.** Catching this without being
asked is the best single thing in the 11d report; the rule should now say it out loud.
