# Day 12a — the guards and the primitives

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. `d4caddc` is committed. 827 unit · 264 integration · 61 e2e.
The owner ran the 11e browser pass and every item passed.

**Phase 3 begins: Farsi with RTL, and Radix primitives.** It is about 25 hours across three sessions.
Today is the foundation — guards and component swaps. **No language change, no visual redesign.**

---

## Read

1. **`PHASE3_LOCALIZATION_AND_UI_SPEC.md`** — all of it. It is short and it is the whole brief.
   §1, §2 and §5 are today.
2. `CLAUDE.md`, `ARCHITECTURE.md` (through D-13x, both banners, §7 and its two rules)
3. `DAY10_PUNCH_LIST.md` — items **B1** and **B3**
4. `client/design/tokens.css` and `tokens.test.ts` — you are not changing these today, but know what
   they guarantee before touching anything they style.

---

## The rule that governs the whole phase

> **Every existing behavioural test passes unmodified.**

827 + 264 + 61 tests encode what this app does. This phase changes how it looks and reads — not what
it does. If a test has to change, that is a **behaviour** change: stop, say why in the decision log,
and do not edit it quietly to make a refactor green.

---

## What today is

### 1. The logical-property guard — spec §5

The single most important thing in the phase. A test that scans every `.module.css` and fails on a
physical directional property: `padding-left/right`, `margin-left/right`, `border-left/right`,
bare `left:`/`right:`, `text-align: left/right`, and the `-left`/`-right` variants of anything else.

Then convert the existing files to logical properties. There are ~40 of them; most changes are
mechanical.

Without this guard, the next feature reintroduces an LTR assumption and nobody sees it until the
Farsi layout is wrong in one corner. **A rule nothing enforces is a comment** — this project has
proved that four times.

### 2. The digits guard — spec §2

No `Intl.NumberFormat`, no `toLocaleString`, no `toLocaleDateString`, no Arabic-Indic or Extended
Arabic-Indic digit characters anywhere in the client.

**Latin digits, always, in both languages**, because he reads these numbers against MetaTrader and
TradingView. `۴۴۰۰.۰۰` beside a terminal showing `4400.00` is a misread trade.

Prove both guards the §7 way: introduce the violation, watch it go red **for the stated reason**,
revert.

### 3. The direction provider — spec §5, §7

`dir` on `<html>`, driven by a language preference in `localStorage`, with Radix's
`DirectionProvider` reading the same source. Default **Farsi** — but nothing is translated yet, so
today this only proves the plumbing: flipping the preference flips `dir` and the layout mirrors
correctly, with English text.

**That is today's real test of item 1.** If the mirrored layout is broken anywhere, the logical
conversion is incomplete, and you will find it now rather than after 400 strings have moved.

### 4. Radix Tabs — and B1 closes with it — spec §12

`@radix-ui/react-tabs` replaces the hand-rolled `DayTabs`. It implements the WAI-ARIA tablist
contract correctly, which is punch-list **B1** — *"currently broken, not merely imperfect"* on day 10,
carried by six sessions since.

Closing it with a correct implementation beats hand-rolling it a seventh time. Record in the decision
log what the dependency replaced, per `CLAUDE.md`.

The day tabs carry the `1`–`9` digit keymap and the card counts. **`keymap.ts` and its tests must not
change** — if Radix's Tabs forces a keyboard-handling change, that is a behaviour change and needs a
line saying why.

### 5. Radix Select — spec §12

`@radix-ui/react-select` for Symbol and Direction. A native `<select>` cannot be styled, so this is
where most of *"looks more professional"* actually comes from.

The 11d ruling still holds: **an unset Direction shows nothing selected.** A Radix Select with no
value must render empty, not fall back to the first option. That is D-120 and it is easy to lose in
a component swap — assert it.

### 6. Punch-list B3 — spec §13

Focus breaking on the last press of a reorder sequence in the image strip. Radix does not cover it;
it is hand work. It is in the same area as the Tabs work, so do it while the context is loaded.
Six sessions old.

---

## What today is NOT

- **No translation.** No locale files, no Farsi strings. That is 12b.
- **No visual redesign.** `tokens.css` and `tokens.test.ts` are untouched today; the polish pass is
  12c.
- **No Tailwind, no shadcn.** Declined, with reasons, in spec §0.
- **No Jalali.** Spec §10–§11, and the calendar structure stays Gregorian.
- **No `design/Dialog.tsx` swap** unless it demonstrably gains something — it already uses native
  `<dialog>` and passed its browser check. Spec §12.
- **No new features.** If this phase changes what the app does, something has gone wrong.

---

## The sequence

1. Read the spec, then `ARCHITECTURE.md`.
2. Plan in plan mode, hours per item, arithmetic checked.
3. Run **`scope-warden`**. Binding. Tell it the phase is ~25 h over three sessions and that the
   guards must land today whatever else is cut.
4. Show the plan and wait.
5. Build: guards first → logical conversion → direction plumbing → Tabs → Select → B3.
6. `pnpm verify` and `pnpm test:smoke` green, **with no test file modified**. If any were, list them
   and say why.
7. Append decisions to `ARCHITECTURE.md`, including what each dependency replaced.
8. Commit. Hand the owner a browser list — in particular, **the RTL flip with English text**, which
   is the one thing only a person can judge.

## Done means

Flipping the direction preference mirrors the entire app correctly, with English text and every test
still passing. A physical `padding-left` fails the build. A Persian digit fails the build. The day
tabs are a real tablist, and B1 and B3 are closed after six sessions.

---

## On premises

Verified by reading the repo: CSS Modules throughout with ~40 `.module.css` files, `design/tokens.css`
(9 KB) with `tokens.test.ts`, Vazirmatn already bundled in `design/fonts/`, no Tailwind in
`package.json`, and the six design components. Not verified: the current contents of `DayTabs.tsx`,
`keymap.ts`, and punch-list items B1 and B3.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
