# Day 17 — the day view he actually uses

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Day 16 is committed: the read-only guard, the ported connector,
its optionality proven, and the terminal list.

**This session touches no MetaTrader code.** It is five findings from daily use of the day view, and
one of them overrules a decision made three days ago. About 6 hours.

The `#plan` fill is the next session and it is the reason the MetaTrader phase exists — **nothing here
may grow into it.**

---

## Read

1. `client/features/journal/MonthPage.tsx`, `DayTabs.tsx`, `MonthHeader.tsx`
2. `client/features/cards/NewCardBar.tsx`, `CardList.tsx`
3. **`PROMPT_DAY14G.md` §1 and §3, and D-232** — §2 below reverses part of it and must say so
4. 14c's collapsible work and its preference (`hamrah.cards.collapsed`)
5. 14e's deleted-cards view and undo strip
6. `CLAUDE.md`, `ARCHITECTURE.md` §7

## The rule

> **Every existing behavioural test passes unmodified — except where §5 says otherwise, and that
> exception is stated with its reason.**

---

## 1. The header sticks — 30 minutes

The balance and the month row scroll away on a long day, which is when they matter most.

**Only the balance and month row.** Not the day tabs — sticking those eats a third of a 600px column.
Both themes, both directions, logical properties as always.

## 2. Delete becomes a 15-second window — and this reverses 14g §1

**The owner has overruled the two-step design, and the overrule is recorded with both arguments, the
way `BACKUPS_KEPT = 3` was.**

- **His case:** deleting the wrong card is rare, and pressing *delete permanently* one at a time in the
  deleted view is friction on every cleanup.
- **The case against, which he has heard and set aside:** the incident that created this feature —
  2026-09-16 — was noticed *hours* later, while writing up the day. **A 15-second window would not have
  caught it.**

Write both into the decision. A reversal recorded with only the winning argument is how the next
person re-litigates it from scratch.

### What to build

> Delete → the card is soft-deleted → **a strip with a visible countdown and an Undo** → at zero, it
> is hard-deleted automatically.

- **Prominent, not a toast.** The countdown is visible and readable; this is the only thing standing
  between a mis-click and a permanent loss.
- **Several deletes collapse into one strip** — *"3 cards"*, one Undo that restores all of them. Not
  three stacked timers.
- **Dismissing the strip does not accelerate anything.** Closing it leaves the timer running; it never
  means "yes, delete it now".
- The existing delete dialog stays. This changes what *happens after* confirming, not the confirmation.

### The timer is client-side, and that decides one thing

**If the tab or the app closes before the countdown ends, the hard delete does not happen** and the
card stays soft-deleted. That is correct and must not be "fixed" with a server-side scheduler —
scheduling destructive work that fires while nobody is watching is exactly what 14d §2 refused for
backups.

> **So the deleted-cards view from 14e stays.** It is where cards whose timer never fired live, and it
> keeps a manual permanent delete available. The timer is a shortcut for the common case, not a
> replacement for the view.

This also answers his friction: far fewer cards reach that view at all.

### One fact for the decision, not an argument

14g §3 says an existing backup still holds a hard-deleted card for up to seven days. **That is not
true of a card created and deleted on the same day** — 14d's backup runs on the first write after the
day changes, so a card written this morning and deleted this afternoon is in no backup at all.

**For that case the 15 seconds is the entire window.** State it plainly in the decision. It is the
most likely case, and someone will otherwise assume backups cover it.

## 3. Bulk selection in the deleted-cards view — 45 minutes

Even with §2, cards reach that view. **Multi-select and one "delete permanently" for the selection**,
with 14g §3's dialog stating the totals across all of them.

Its §1 rule is unchanged: still only reachable from that view, still two deliberate acts.

## 4. The new-card control moves into the header — 1 hour

Today the new-card bar sits below every card, so adding one on a long day means scrolling to the
bottom. A compact control beside the fold buttons, **inside §1's sticky header**, so it is reachable
from anywhere in the day.

**Say this explicitly in the decision, because it reads as a bug otherwise:** the control moves to the
top; **the card is still created at the end of the day**, by `sort_index` as it always was. The
control's position and the card's position are different things.

Keep the bottom bar or remove it — your call from the code, but say which and why.

## 5. Folded is the default; the checkbox goes — 1 hour

Remove "Start folded" and the `hamrah.cards.collapsed` preference. Cards always start folded; 14c §5's
per-card state within a view is unchanged.

### This breaks tests, and that is allowed here

14c §2 chose expanded **precisely because** every e2e spec that reads card content reads it from the
screen. Flipping the default breaks those.

> **Fix it by making the tests set the fold state explicitly, not by keeping the default for their
> sake.** A test that depends on a default is a test that breaks when the default changes — the fix is
> correct on its own terms.

This is the one place this session modifies existing test files. **Name them in the decision log with
the reason**, per the phase rule.

---

## What today is NOT

- **No MetaTrader code, no connector, no fill.** Next session.
- **No card chaining.** The owner asked for it; it is a later session, and §2 of that work is a
  distinction that must not be pre-empted here: **a link he draws by hand and the `#result → #trade`
  pairing Net R needs are two different columns with two different meanings.**
- **No schema change, no migration.** Nothing today touches the database.
- **No server-side scheduler.** §2.
- **No change to 14g §1's reachability rule.** §3.

## The sequence

1. Read, including 14g §1 and D-232 — you are reversing part of a decision and should see what it
   said.
2. Plan in plan mode. **About 6 hours. If the plan is over 8, something has been added.**
3. Run **`scope-warden`**. Binding. §2 is the session's reason for existing; §1, §4 and §5 are small
   and go together.
4. Show the plan and wait.
5. Build: §1 → §4 → §5 and its test fix → §2 → §3.
6. `pnpm verify` and `pnpm test:smoke` green, both directions, both themes. **Only §5's test files
   modified**, named in the decision.
7. Append decisions — §2's overrule with **both** arguments, and its same-day-backup fact.
8. Commit.
9. Hand him a browser list: delete a card and let the countdown run out; delete one and undo at second
   ten; delete three at once and undo all; delete one and **close the tab before zero**, then find it
   in the deleted view; add a card from the header on a day long enough to scroll.

## Done means

The balance stays on screen, a new card is one click away wherever he is in the day, every day opens
folded, and a mis-clicked delete is fifteen seconds and one button from coming back — with the view
still there for the ones he notices later.

---

## On premises

Verified from the owner's screenshot on 2026-09-18: the day view shows a "Start folded" checkbox with
"Fold all" and "Unfold all" beside it; the balance and month row scroll with the page; cards are folded
to one line as 14c built them.

Not verified: where the new-card bar is composed and whether it is one component or several; whether
14e's undo strip already has a countdown or only a button; and whether any e2e spec sets the fold
preference today or relies on the default. **§5's cost depends on that last one — check it before
planning.**

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
