# Day 12b-3 — the rest of the Farsi, and closing phase 3

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. `563a7ed` is committed: 965 unit · 264 integration · 142 e2e,
both directions. The owner ran the 12b-2 browser pass and every item passed, including the return to
English.

**About half the app is still English under `fa`**, which is D-165. Today finishes it. Phase 3 then
closes, and phase 4 — the shell and the look — begins in the next session.

---

## Read

1. **`FARSI_COPY_REVIEW.md`** — **the copy for today's screens is already approved.** Sections 5
   through 12 cover `#result`, screenshots and the viewer, the calculator, open plans, the delete
   dialogs, accounts, and backup and restore. **There is no second review round**: use what is in
   the Farsi column.
2. `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §2, §4, §8, §9
3. `CLAUDE.md`, `ARCHITECTURE.md` (through D-166, both banners, §7 and its rules)

The phase rule is unchanged and has held for four sessions:

> **Every existing behavioural test passes unmodified.** If one must change, that is a behaviour
> change: say why in the decision log.

---

## What today is

Everything left on D-165:

- the `#analysis`, `#note` and `#result` form labels
- screenshots, the image strip, and the viewer
- the calculator
- the open-plans strip
- accounts — the list, the form, the thresholds
- backup and restore
- the delete-account dialog

Plus, for each: **figures isolated so they read in order**, and **number boxes `dir="ltr"`** — the
same two rules that fixed the balance and the risk figure in 12b. The account's starting balance, the
threshold boxes and the calculator's account size all qualify.

## The mechanical proof that today is finished

The literal-text lint rule carries an allow-list of the files that still hold text, and **the list may
only shrink**. Thirty-five files were on it after 12b.

**After today it should be at or near zero.** Report the number. That is the honest measure of
whether the translation is complete — not a count of screens that look Farsi.

Whatever remains on it, name each file and why.

---

## Apply 12b-2's own lesson while you are here

You found that `round-trip.spec.ts` cleared all browser storage, so half of each RTL round-trip had
silently run LTR since 12b — and the precondition added in 12a did not catch it, because **it checked
once at the start and the condition was destroyed mid-test.**

> **A condition checked once at the gate is not an invariant.**

Where a test depends on direction or language, assert it **where it matters**, not only before the
first spec. The round-trip comparison should read the document's direction and include it in what it
asserts, so a test that lost its direction fails on the spot instead of passing in the wrong mode.

Add that as the third standing rule in `ARCHITECTURE.md` §7, beside the red-run rule. It also
generalises D-070's health check from day 10, which has the same one-time limitation.

---

## What today is NOT

- **Do not move the language toggle.** It stays where 12b-2 put it. **13b** moves it into the toolbar
  beside a new theme toggle — moving it twice is waste, and the owner already knows it is hard to
  find.
- **No Radix Select, no Jalali label, no arrow-direction work.** Those moved into **13a**, where they
  meet the layout work on the same surfaces. Phase 4 spec, Part E.
- **No theme, no layout, no motion, no PWA.** Phase 4.
- **Server refusals stay English** (D-159), unchanged.
- **No new features.**

---

## Closing phase 3

When the screens are done:

- `SPEC.md` — record what phase 3 delivered and what it deliberately did not.
- `ARCHITECTURE.md` §7 — the phase report in the same format as the previous ones, plus the new
  standing rule above.
- Say plainly whether anything in `PHASE3_LOCALIZATION_AND_UI_SPEC.md` was left undone, and where it
  went.

---

## The sequence

1. Read the approved copy first — it is the specification for today.
2. Plan in plan mode, hours per item, arithmetic checked.
3. Run **`scope-warden`**. Binding.
4. Show the plan and wait.
5. Build.
6. `pnpm verify` and `pnpm test:smoke` green, **both directions, with no existing test file
   modified.** Report the allow-list count.
7. Append decisions, close phase 3, commit.
8. Hand him a browser list, in Farsi, covering the screens that changed today — especially accounts
   and backup, which he has not seen in Farsi at all.

## Done means

He can set the language to Farsi and use **every screen** of the app without meeting an English word
that was meant to be translated — and the lint rule's allow-list says so mechanically, not by
inspection.

---

## On premises

Verified: the 12b-2 report, and `FARSI_COPY_REVIEW.md` as written on disk — sections 5–12 carry the
approved copy for today's screens. Not verified: which 35 files are currently on the allow-list.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
