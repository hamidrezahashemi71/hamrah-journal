# Day 13b-2 — the controls, and the feel

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**, phase 4. `8ca9109` is committed: 1082 unit · 264 integration ·
162 e2e, both directions, both themes. The owner ran the 13b browser pass. The light theme, the
palette guard, and both toolbar preferences are in.

**This is a short session — roughly 5.5 hours. Do not fill it.** It exists so that one item stops
being deferred.

---

## Read

1. **`PHASE4_SHELL_AND_POLISH_SPEC.md`** §7 and Part E
2. `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §12 — the Radix table and what each primitive replaces
3. `CLAUDE.md`, `ARCHITECTURE.md` (through D-189, both banners, §7 and its rules)

## The rule, unchanged

> **Every existing behavioural test passes unmodified.** A test that must change is a behaviour
> change: say why in the decision log.

---

## 1. Radix Select. First, before anything else in this session.

It has now been deferred three times — **D-149, D-182, D-189.** Three deferrals of the same 2.5-hour
item is not scheduling, it is avoidance, and it is happening because the item keeps being placed last
and last is what gets cut.

Two things are still untrue because of it:

- *"real styled controls"* — part of what the owner actually asked for. A native `<select>` cannot be
  styled, so Symbol and Direction are the two places the app still looks like a form on a web page.
- **D-120 is unasserted in the control that will ship.** The rule — *an untouched Direction shows
  nothing selected, never the first option* — is currently proved against a native select that is
  about to be replaced.

So: **Symbol and Direction become `@radix-ui/react-select`, and the first test written is D-120's.**
Prove it the §7 way: make the Select fall back to its first option, watch it go red for that reason,
revert.

Radix reads direction from the provider wired in 12a. **Check that it does, in Farsi**, rather than
assuming — the menu opening on the wrong side is the kind of thing only a person sees.

Record in the decision log what the dependency replaced, per `CLAUDE.md`.

## 2. The nine things that make it feel native — spec §7

Moved here from 13b by `scope-warden`. They pair with item 1: both are *"the controls behave like an
application"*.

| | |
|---|---|
| no text selection on chrome | buttons, labels, tabs, toolbar. **Card prose stays selectable — D-136 stands** |
| `:focus-visible`, not `:focus` | rings for the keyboard, not for every mouse click |
| no tap highlight | `-webkit-tap-highlight-color: transparent` |
| `overscroll-behavior: none` | the page stops bouncing at its ends |
| a real `:active` state | on every control |
| scrollbars styled to the theme | **both themes** — the single most "web page" detail there is |
| motion tokens | if 13b did not land them, they land here |
| 120–200 ms | longer reads as sluggish, not smooth |
| `prefers-reduced-motion` | honoured, tokens set to zero |

The tokens land here; the animations that use them are 13c.

## 3. One line into `ARCHITECTURE.md` §7

You did the right thing with the `applyTheme` proof that would not go red: you recorded why instead
of changing the mutation until something failed. That is worth being a rule, because the temptation
runs the other way and proves nothing.

> **If a mutation will not go red, write down why. Do not go looking for a mutation that will.**

Add it as a corollary to the red-run rule.

---

## What today is NOT

- **No motion or skeletons beyond the tokens.** 13c.
- **No PWA, no manifest, no service worker, no build script, no data-root change.** 13c.
- **No layout or palette changes.** 13a and 13b settled those; do not re-open them.
- **No new features, and nothing removed.**

## The sequence

1. Read. Start with the Radix table and D-120.
2. Plan in plan mode. **If the plan exceeds ~6 hours, something has been added that does not belong —
   check before building.**
3. Run **`scope-warden`**. Binding. Tell it item 1 is not cuttable under any circumstance: it is the
   reason this session exists.
4. Show the plan and wait.
5. Build: Select and its D-120 test → §2 → the §7 line.
6. `pnpm verify` and `pnpm test:smoke` green, **both directions and both themes**, no existing test
   file modified.
7. Append decisions. Commit.
8. Hand him a short browser list — the Select open in Farsi on both themes, and an untouched
   Direction showing nothing.

## Done means

Symbol and Direction are styled controls that open on the correct side in Farsi and still show
nothing when nothing has been chosen — and that last fact is asserted against the control that
actually ships. No stray text selection on a button, no focus ring from a mouse click, no pale
scrollbar down the side of a dark app.

---

## On premises

Verified: your 13b report. Not verified: whether the motion tokens landed in 13b or were cut with the
rest of §7, and how Symbol and Direction are currently composed.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
