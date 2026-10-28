# Day 13b — two themes, the toolbar, and the feel

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**, phase 4. `a3432e6` is committed: 991 unit · 264 integration ·
152 e2e, both directions. The owner ran the 13a browser pass and every item passed — the 600px column
and the position block are in.

Today: the second theme, the two toggles he cannot currently find, the Radix Select that moved out of
13a, and the small things that make a web page feel like an application.

---

## Read

1. **`PHASE4_SHELL_AND_POLISH_SPEC.md`** — §4, §5, §7 and Part E are today.
2. `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §12 — the Radix table and what each primitive replaces.
3. `CLAUDE.md`, `ARCHITECTURE.md` (through D-180, both banners, §7 and its three rules)
4. `client/design/tokens.css` and **`tokens.test.ts` — read the test first.** It is today's
   specification, not a thing you update afterwards.

Then `design:design-system` and `design:accessibility-review` if the plugin loads; say so if it
still does not.

## The rule, unchanged

> **Every existing behavioural test passes unmodified.** A test that must change is a behaviour
> change: say why in the decision log.

---

## Order matters today. Two things come first.

### 1. Fix the test helper — before you add a single button

You reported it and left it, correctly:

> *`bidi.spec.ts` and `openADay` can pick the wrong button when the test journal is completely empty.*

**A helper that can pick the wrong button is the same defect class that has now cost eight
findings** — the suite acting on something other than what it names, and reporting success.

And today makes it worse: the toolbar gains two more buttons. Fixing a wrong-button helper **after**
adding buttons to the surface it searches is the wrong order.

Make it select unambiguously, and prove it the §7 way against an empty journal.

### 2. Extend `tokens.test.ts` before you write the light palette

`tokens.test.ts` carries day 10's contrast work. **A light theme that fails it is not shipped.**

So: extend the test to run its assertions against **both** palettes first, watch it fail for the
missing light values, and only then write them. Writing the palette first and adjusting the test to
suit is how a contrast guarantee quietly becomes a comment.

---

## What today is

### 3. The light theme — spec §4

Default follows `prefers-color-scheme`; an explicit choice overrides it and is stored the same way as
the language preference.

He will probably keep dark, beside dark charts. Build it properly anyway: **the token system either
supports a second theme or it was never a token system.**

**The logo switches with the theme.** `brand/logo.svg` uses the bone stroke for dark. On light it
needs the dark stroke — `brand/preview.png` shows both. If the mark appears in the toolbar, it must
follow the theme, or it vanishes on one of them.

### 4. The toolbar, with both toggles — spec §5

The language switch exists but sits inside the Accounts page, which is why *«هنوز نمیبینم»*. The
feature works; the placement is wrong.

**Theme and language are one pair of app preferences and sit together in the toolbar**, beside
`محاسبهٔ حجم` and `حساب‌ها`. Two compact controls, not two labelled rows — the column is 600px now
and the toolbar is inside it.

**Move it. Do not leave a second copy in Accounts.** Two controls for one setting is a second source
of truth, which is D-003's argument applied to the interface.

### 5. Radix Select — spec Part E, moved from 13a

Symbol and Direction. The e2e form reader fails loudly now (12b), so the swap is safe.

**The 11d ruling holds: an unset Direction shows nothing selected**, never the first option. That is
D-120, it is easy to lose in a component swap, and it is exactly the display-versus-record class.
Assert it.

Radix reads direction from the provider wired in 12a — check it does, in Farsi, rather than assuming.

### 6. The nine things that make it feel native — spec §7

| | |
|---|---|
| no text selection on chrome | buttons, labels, tabs, toolbar. **Card prose stays selectable — D-136 stands** |
| `:focus-visible`, not `:focus` | rings for the keyboard, not for every mouse click |
| no tap highlight | `-webkit-tap-highlight-color: transparent` |
| `overscroll-behavior: none` | the page stops bouncing at its ends |
| a real `:active` state | on every control |
| scrollbars styled to the theme | the single most "web page" detail there is |
| motion tokens | two or three durations and one easing in `tokens.css` |
| 120–200 ms | longer reads as sluggish, not smooth |
| `prefers-reduced-motion` | honoured, tokens set to zero |

The motion **tokens** land today; the animations that use them are 13c.

---

## Scope and the cut order

Roughly 13 hours, which is over a day. Give `scope-warden` this order directly:

1. **Never cut:** the helper fix, and extending `tokens.test.ts` before the palette.
2. **First cut:** §6, the nine native items — they pair naturally with 13c's motion work.
3. Everything else holds.

## What today is NOT

- **No motion, no skeletons.** 13c, using the tokens set today.
- **No PWA, no manifest, no service worker, no build script, no data-root change.** 13c.
- **No Tailwind, no shadcn.** Phase 3 §0.
- **No layout changes.** 13a settled the column; do not re-open it.
- **No new features, and nothing removed.**

## The sequence

1. Read `tokens.test.ts` first.
2. Plan in plan mode, hours per item, arithmetic checked.
3. Run **`scope-warden`** with the cut order above. Binding.
4. Show the plan and wait.
5. Build: helper fix → test extension → light palette → toolbar and toggles → Select → §6.
6. `pnpm verify` and `pnpm test:smoke` green, **both directions and both themes**, with no existing
   test file modified.
7. Append decisions. Commit.
8. Hand him a browser list covering **both themes** — including the logo on light, and the Direction
   control showing nothing selected on a fresh card.

## Done means

He can switch theme and language from the toolbar without hunting for them, the light theme passes
the same contrast assertions the dark one does, Symbol and Direction are real styled controls that
still show nothing when nothing is chosen, and the app stops behaving like a document — no stray text
selection on a button, no focus ring from a mouse click, no pale scrollbar down the side.

---

## On premises

Verified: your 13a report and the owner's browser pass. Not verified: what `tokens.test.ts` currently
asserts, where the toolbar is composed, and whether the logo is rendered in the app at all today.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
