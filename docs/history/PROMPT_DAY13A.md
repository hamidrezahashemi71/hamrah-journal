# Day 13a — the 600px column

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. `563a7ed` is committed: 965 unit · 264 integration · 142 e2e,
both directions. The owner ran the 12b-2 browser pass and every item passed, including the return to
English.

**Phase 4 begins.** The owner has asked for the app to look professional and feel native, to open
with one click, and to keep every bit of what it does. About 26 hours across three sessions.

Today is the one that decides how the app is shaped.

---

## Read

1. **`PHASE4_SHELL_AND_POLISH_SPEC.md`** — all of it. §2, §3 and Part E are today.
2. `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §10–§12 — the Jalali rule and the Radix table.
3. `CLAUDE.md`, `ARCHITECTURE.md` (through D-166, both banners, §7 and its three rules)
4. `client/design/tokens.css` and `tokens.test.ts` — read them; you are not changing them today.

Then **`design:design-critique`** on the real screens before you decide the position block, and
`ui-ux-pro-max`. If the design plugin still does not load, say so and proceed.

---

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

The owner's words: *«کارآمدی فعلی رو کاملا حفظ کنه»* — keep everything it currently does. A test that
must change is a behaviour change: stop, say why in the decision log, do not edit it quietly.

**And a matching rule for today specifically: no figure currently on screen leaves the screen.** The
column gets narrower; the information does not get smaller. If something will not fit, that is a
layout problem to solve, never a field to drop.

---

## What today is

### 1. The 600px content column — spec §2, §3

A centred column, `max-inline-size: 600px`, **balance rail included**. The window may be any width;
the column does not grow.

His reason, which is the design brief: rows currently span ~1900px, so the eye travels the whole
width back at the end of every line — *«چشم دو دو میکنه»* — and the figures that matter are strung
out among the ones that do not.

### 2. The position row becomes a block — this is the real work

Today a `#plan` row is one long line: `SIZE 0.09 · ENTRY 4400.00 · STOP 4390.00 · TARGET 4420.00 ·
R:R 2.00 · RISK 90.00 USD · 0.90%`.

Inside 600px it becomes a compact grid that wraps, **with risk and R:R carrying more visual weight
than the rest** — they are what he is checking when he scans a day.

This is the one place in the phase where the design must be opinionated rather than tidy. Run
`design:design-critique` on a real screenshot first; do not design it from the markup.

Keep in mind what the numbers are for: he reads them against MetaTrader. Latin digits, the §2 rule,
unchanged.

### 3. Radix Select — spec Part E

Symbol and Direction. Deferred out of 12c so the e2e form reader could be made to fail loudly first;
that is done, so it is safe now.

**The 11d ruling holds: an unset Direction shows nothing selected**, never the first option. That is
D-120 and it is easy to lose in a component swap — assert it.

### 4. The arrows and the Jalali label — spec Part E

- The `←`/`→` glyphs and the viewer's arrow keys still assume LTR. Follow **visual** direction.
- Jalali as a **secondary label only**. Structure stays Gregorian — phase 3 §10–§11.
- The rule from the copy review: **Gregorian is written in Latin, Jalali in Persian.**
  `15 Sep · 24 شهریور` — the two calendars tell themselves apart with no label.

---

## What today is NOT

- **No theme work.** `tokens.css` and `tokens.test.ts` untouched. The light palette is 13b, and its
  test is extended **before** the palette.
- **No toolbar toggles.** 13b.
- **No motion, no skeletons, no PWA, no manifest, no build script.** 13c.
- **No Tailwind, no shadcn.** Phase 3 §0.
- **No new features, and nothing removed.**

---

## The sequence

1. Read the spec. Screenshot the current screens and run `design:design-critique` on them.
2. Plan in plan mode, hours per item, arithmetic checked.
3. Run **`scope-warden`**. Binding. Tell it the phase is ~26 h over three sessions and that the
   column and the position block land today whatever else is cut.
4. Show the plan **and the intended position block** and wait — the owner will want to see that shape
   before it is built.
5. Build.
6. `pnpm verify` and `pnpm test:smoke` green, **both directions, with no test file modified.** If any
   were, list them and say why.
7. Append decisions to `ARCHITECTURE.md`.
8. Commit. Hand him a browser list — at the width he actually uses, in Farsi.

## Done means

A day of cards reads as one compact column he can take in without his eye travelling, risk and R:R
are the first things he finds on a plan, Symbol and Direction are real styled controls, arrows point
the way the screen does, and every number that was there before is still there.

---

## On premises

Verified by reading the repo earlier in this phase: CSS Modules with ~30 `.module.css` files,
`design/tokens.css` with `tokens.test.ts`, the six design components, Vazirmatn bundled, no Tailwind.
Not verified: the current markup of `CardList`, `OpenPlans`, the balance rail, or how the position
row is composed today.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
