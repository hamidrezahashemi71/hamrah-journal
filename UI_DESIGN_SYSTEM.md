# UI_DESIGN_SYSTEM — the design system of HAMRAH-JOURNAL

**Binding**, like `SPEC.md` (DS-1, 2026-10-29, D-816). Read it before any session that touches `client/`.
**Derived from the code that exists** — `client/design/` (the shelf), `client/design/tokens.css` (the tokens) and the
patterns the features share. Where the code and the August v0 (`docs/specs/UI_DESIGN_SYSTEM_v0_2026-08-29.md`, history)
disagree, **the code is the fact**, and the disagreement is a row in §8 for the owner — never resolved in passing.

Enforced, not only written: `client/design/palette-use.test.ts` (no colour outside `tokens.css`),
`logical-properties.test.ts` (no physical left/right), `contrast.test.ts` and `tokens.test.ts` (contrast, both themes),
`design-system-doc.test.ts` (§3 is exactly the shelf; §4 sources exist; §5 is not built yet).
**Changing a rule here is an edit to this file in the same diff as the code** — the doc test makes the shelf half of
that mechanical.

---

## 1. Character and laws

**A calm instrument — never art direction tied to P&L.** Closer to accounting software than to a trading terminal: the
app looks the same on a red day and a green day. No celebration, no alarm, no pulsing red, no confetti. Excitement is the
enemy of the behaviour this journal exists to build. Density is medium-high (UX rule 9: a journal is read by scanning);
motion is felt, not seen (120–200 ms, none under `prefers-reduced-motion`).

The laws, each binding:

1. **Redundancy — colour is never the only channel.** Profit/loss, a rule kept or broken, a mood, a state: colour plus at
   least one of sign (`+`/`−`), glyph (✖ ⚠ ✓), position, or words. A screen stripped to grey must still read. (D-140)
2. **Badges are states, toasts are events.** Anything that asks for action is a persistent mark that survives a reload;
   a toast only reports an action just completed and never carries information found nowhere else.
3. **Numerals are Latin** in both locales (UX rule 5) — tabular where they align (`.tabular`). Persian digits only inside
   prose a model wrote.
4. **4-px grid.** Space comes from the `--space-*` scale (§2.3); the off-scale values that exist are §8 rows.
5. **Logical CSS properties only.** `inline-start/end`, `block-start/end`; direction is set once on `<html dir>`.
   Mirroring exceptions: charts, numeric inputs and prices, hashtags, code/hashes, clock times.
6. **WCAG 2.1 AA on both themes**: text ≥ 4.5:1, a non-text boundary or indicator ≥ 3:1, measured from `tokens.css` in
   CI — never eyeballed. Full keyboard operation with the one focus ring (`--focus-ring`, 2 px, never removed).
7. **Semantic tokens only in components.** The raw palette lives one layer down; a component never names it.
8. **Profit and loss are the only saturated colours.** Every other tone (a rule kept, news, a heated mood, practice) is
   held by `tokens.test.ts` to at most half of `--profit`'s saturation.

---

## 2. Tokens (single source: `client/design/tokens.css`)

Two layers: raw palette → semantic names. Dark is `:root`; light is `:root[data-theme='light']`, written by `main.tsx`
before first render (stored choice, else `prefers-color-scheme`). With no script the app is dark.

### 2.1 Semantic colour

| Token | Role | Dark | Light | Used by |
|---|---|---|---|---|
| `--bg-page` | the page | `#14120f` | `#faf8f4` | body, primary-button text |
| `--bg-rail` | sidebar, side column | `#191713` | `#f6f4ef` | sidebar, `--bg-media` |
| `--bg-surface` | toolbar, bars, cards' ground | `#1e1b17` | `#f3f0ea` | 15 sheets |
| `--bg-raised` | dialogs, inputs, raised boxes | `#2a2620` | `#ffffff` | 20 sheets |
| `--bg-hover` | a row pointed at | `#2a2620` | `#ece8e0` | 16 sheets |
| `--bg-raised-hover` | secondary button pointed at | `#3a342c` | `#efece5` | Button |
| `--border` | hairline between own surfaces | `#3a342c` | `#ddd7cc` | 41 sheets |
| `--border-strong` | a stronger hairline | `#554e44` | `#b9b2a0` | 20 sheets |
| `--border-control` / `-hover` | an input's edge (SC 1.4.11, 3:1) | `#786e60` / `#9c9287` | `#8a8172` / `#5f5849` | Field, SelectMenu… |
| `--text-primary` | body text | `#ede7dd` | `#241f19` | everywhere |
| `--text-secondary` | secondary text | `#9c9287` | `#6f6656` | 88 sheets |
| `--text-faint` | recessive but readable text | `#8d8271` | `#746a5b` | 18 sheets |
| `--text-disabled` | an inactive control only (WCAG-exempt) | `#6e665b` | `#938a7b` | 7 sheets |
| `--profit` / `--loss` | money up / down — with a sign, always | `#5fbfa0` / `#d98366` | `#1f7a5e` / `#b8431f` | Money, results |
| `--compliance-within` | a rule kept (D-222) | `#96ab87` | `#516a3e` | stamps, verdicts |
| `--news` | a news day (WRAP-2) | `#b3a68e` | `#69563a` | day edge, «خبر» badge |
| `--mood-steady` / `-heated` / `-low` | mood tones (FIELD-1F) | olive / `#b4978e` / secondary | olive / `#82584a` / secondary | MoodControl |
| `--caution` | a ⚠ gate row (GREEN-3) — never the loss red | `#b4978e` | `#82584a` | sizing panel |
| `--practice` | the simulator, and only it (SIM-3, D-758) | `#b48fae` | `#7a4a70` | TransportBar, SimShell, DayPicker |
| `--kind-analysis…balance` | card-kind hashtags (registry-named) | 6 low-chroma hues | deepened | CardShell `--kind-accent` |
| `--tag-*` (8) | his tag chips' border and dot, never text (3:1) | palette hues | deepened | Tags |
| `--star` | ★ on a starred card | `#c8a45c` | `#7a5a1e` | card marks |
| `--focus-ring` | the one focus ring | `#ede7dd` | `#241f19` | `:focus-visible` |
| `--accent-fill` / `--on-accent-fill` / `--accent-fill-hover` | primary button | bone / ink / `#fffaf2` | ink / paper / `#3c342a` | Button |
| `--today-mark` | the rule under today's tab (3:1) | faint | faint | DayTabs |
| `--mark-stroke` / `--mark-fill` | the logo's hollow / filled bar | primary / gold | primary / gold | Mark |
| `--day-off` | a market-closed day (mix of faint) | — | — | calendar strip |
| `--scrim` | wash behind media controls (mix of page) | — | — | ImageStrip |
| `--backdrop` | dimming behind a modal / narrow sidebar | `rgb(10 9 7 / 70%)` | same | Dialog, Sidebar |
| `--bg-media`, `--scrollbar-thumb`, `--scrollbar-track` | aliases | rail / border-strong / surface | follow | images, `html` |

**Raw palette** (never in a component): ink ramp `--ink-50…900`; paper ramp `--paper-50…900` (light only); the money
pair `--jade`/`--clay` (+ `-deep` for paper); quiet tones `--olive`, `--amber`, `--rust`, `--orchid` (+ `-deep`);
`--gold`. A new tone takes the one hue gap left, ≤ half jade's saturation, and a `tokens.test.ts` row.

### 2.2 Type

| Token | Value | Use |
|---|---|---|
| `--font-ui` | `'Vazirmatn', system-ui, sans-serif` | everything — one face for Persian and Latin, self-hosted (400/500/600 woff2) |
| `--text-xs` | 11 px (0.6875rem) | timestamps, labels, counts — 67 sheets |
| `--text-sm` | 13 px | secondary text, hashtags — 60 sheets |
| `--text-base` | 15 px | body |
| `--text-lg` | 19 px | day heading |
| `--text-xl` | 24 px | the balance figure |
| `--text-2xl` | 30 px | account name (unused in CSS today) |
| `--weight-regular/medium/semibold` | 400 / 500 / 600 | |
| `--leading-tight` / `--leading-body` | 1.25 / 1.5 | |

Numbers that align use `.tabular` (`tnum`). `html { font-size: 16px }` fixes the rem.

### 2.3 Space, radius, elevation, layout, motion

- **Space** (4-px base): `--space-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-6` 24 · `-8` 32 · `-12` 48.
- **Radius**: `--radius-sm` 2 px (focus ring, small controls), `--radius` 4 px (boxes, buttons), `50%` for dots.
- **Elevation**: none as shadows. Depth is a ground step (`--bg-surface` → `--bg-raised`) and, for a modal only,
  `--backdrop`. The only `box-shadow`s are inset rules (`--news`, `--today-mark`).
- **Layout**: `--column-max` 600 px; side feed `--feed-inline-size` 260 px, drawn only with `--feed-room` 280 px spare
  (measured, not a breakpoint — D-625).
- **Motion**: `--motion-fast` 120 ms, `--motion` 200 ms, `--ease-out`; both 0 under `prefers-reduced-motion`.

---

## 3. Components — the shelf (`client/design/index.ts`)

Each entry: anatomy · states · keyboard · RTL · do / don't. The `Source` / `Exports` lines are read by the doc test:
every export of the shelf is here, and nothing here is missing from the shelf.

### Button
Source: `client/design/Button.tsx` · Exports: `Button`
- Anatomy: one `<button type="button">`, label as children. Variants `primary | secondary | ghost | danger`, sizes
  `sm | md` (rule 12 — never booleans). Primary = `--accent-fill` (bone on ink, ink on paper).
- States: hover (each variant its own step), `:disabled`, `:active` press (1 px, global), focus ring.
- Keyboard: native. RTL: nothing to mirror. Do: one primary per dialog. Don't: colour a button to mean profit/loss.

### IconButton
Source: `client/design/IconButton.tsx` · Exports: `IconButton`
- Anatomy: a `Button` (`ghost`, or `danger` by `tone`) size `sm`, a 14-px drawn glyph (`edit` pencil, `delete` trash),
  inside a `Tooltip`. `label` is required: it is the `aria-label` and the tooltip text (D-813).
- Fits the fixed action slots (UX-1 rule 1, D-762). Keyboard: Tab stop, tooltip on focus. RTL: glyphs are symmetric.
- Do: every row's edit/delete is this (`icon-actions.test.ts`). Don't: a text «ویرایش»/«حذف» button; an icon without label.

### InfoHint
Source: `client/design/InfoHint.tsx` · Exports: `InfoHint`
- Anatomy: a 12-px (i) button beside a label; text in `Tooltip`. With `id`, the text also stays in the page, visually
  hidden, for the control's `aria-describedby` (D-814).
- Do: help text («حداکثر 20 نویسه»). Don't: warnings, live figures or errors — those are `Field`'s `note` / `error`.

### Field
Source: `client/design/Field.tsx` · Exports: `Field`, `TextInput`, `TextArea`, `Select`
- Anatomy: label · control slot · (i) hint beside the label · `note` (must-read text under) · `error` (`role="alert"`,
  under). The render prop hands the control `id`, `describedBy`, `invalid` — wiring is never by hand.
- `TextInput`/`TextArea` carry `dir="auto"` (UX rule 5) — `dir="ltr"` for a number, price, money, date or time (D-155);
  spell-check off. `Select` is the native one (two callers; `SelectMenu` is the styled one).
- States: resting edge `--border-control` (3:1), hover, `aria-invalid`, disabled.
- Don't: a hint as a line under one box (it misaligns the row — D-814); `rtl` as a choice.

### ChipGroup (chip / stamp)
Source: `client/design/ChipGroup.tsx` · Exports: `ChipGroup`
- Anatomy: a `role="group"` of `aria-pressed` chip buttons, wrapping; single choice or none — pressing the pressed chip
  clears it. Selection is `aria-pressed` + fill, never colour alone.
- Stamps (a kept rule, a broker stamp, a news badge) are the same visual language read-only: words + a quiet tone.
- Don't: a multi-choice in this control (its own control if ever needed); a chip that editorialises («you oversized»).

### Tooltip
Source: `client/design/Tooltip.tsx` · Exports: `Tooltip`
- Radix Tooltip: opens on hover **and** focus (300 ms, 150 ms skip), closes on Esc and leave; `dir="auto"`; no portal,
  so it works inside a modal `<dialog>`. Child must take a ref (Button does).
- Don't: native `title=` for anything a keyboard user needs.

### Dialog (modal)
Source: `client/design/Dialog.tsx` · Exports: `Dialog`
- Anatomy: native `<dialog>` via `showModal()` (focus trap, inert page, top layer); title (ReactNode, `label` for the
  name), body, `footer`; the × first on screen at the title's start, **sticky** while the body scrolls.
- Rules (FIELD-1A, D-574): Esc and × close every modal; **while `dirty()` says yes they ask «تغییرات ذخیره نشده — بسته
  شود؟»** first («بستن» keeps a card's draft, «ادامهٔ ویرایش» returns). **A click beside a modal never closes it.**
  `closeButton="none"` only on that question itself. Sizes `standard` (≤ 32rem) / `viewer`.
- Don't: a hand-made modal; closing on backdrop click; losing typed text on close.

### CardShell (card header slot)
Source: `client/design/CardShell.tsx` · Exports: `CardShell`
- Anatomy: three columns — time (+ date note, broker stamp) · entry · balance rail (only on rows that moved it). Header:
  `[★ · #hashtag · meta · tag chips] [amount] [actions · «…» · chevron]`.
- **The slot rule (WRAP-3-LIVE item 3, D-762; UX-1 item 1, D-362):** the kind chip and the time are reserved and never
  squeezed; the actions take **no width at rest** — absolute, anchored at the corner, reaching toward the chip only as far
  as it; what does not fit goes to «…» (`cardOverflow.tsx`, `actionFit.ts`), still mounted. The chevron's place is kept
  even with nothing to fold.
- RTL: the hashtag is `<bdi dir="ltr">`; the chevron glyph comes from `useDirection()`. Never branches on kind (rule 7).

### SelectMenu
Source: `client/design/SelectMenu.tsx` · Exports: `SelectMenu`, `NO_VALUE`
- Radix Select, for Symbol and Direction only (D-182); `NO_VALUE` is the explicit "none". Don't adopt it everywhere.

### StepperInput
Source: `client/design/StepperInput.tsx` · Exports: `StepperInput`
- A text number box + two step buttons (out of tab order); wheel steps only while focused; text, never a float.

### HeaderMenu
Source: `client/design/HeaderMenu.tsx` · Exports: `HeaderMenu`, `HeaderMenuCheck`, `HeaderMenuLabel`, `HeaderMenuLink`, `HeaderMenuNote`, `HeaderMenuSeparator`
- A card's «…» (Radix DropdownMenu, portalled above the sticky bar): tag ticks, one link out, overflowed actions.

### RecentChanges
Source: `client/design/RecentChanges.tsx` · Exports: `RecentChanges`, `DisclosureButton`
- A disclosure button (`aria-expanded`/`aria-controls`) and its panel: latest three, «همه (N)» opens a Dialog.

### Money
Source: `client/design/Money.tsx` · Exports: `Money`
- The only renderer of money (`formatMinor`); `tone` explicit, not inferred from sign; code or symbol.

### Small parts
Source: `client/design/Arrow.tsx` · Exports: `Arrow` — an arrow named by reading order (`start`/`end`), glyph from `useDirection()`.

Source: `client/design/BelowBar.tsx` · Exports: `BelowBar`, `BarSlotProvider` — a panel opened from a sticky bar, rendered in flow below it (D-369).

Source: `client/design/Mark.tsx` · Exports: `Mark` — the logo, inline so its stroke follows the theme.

Source: `client/design/Skeleton.tsx` · Exports: `Skeleton` — variants `sync-rows`, `terminal-facts`; words kept in a `role="status"`; still under reduced motion.

Source: `client/design/Toolbar.tsx` · Exports: `Toolbar`, `ToolbarEndContext` — title + actions + the app's end slot.

---

## 4. Patterns — shared shapes that live in features

Not shelf components: each is composed where it is used. The doc test checks each source exists.

### Accordion («وضعیت روز»)
Source: `client/features/day-status/DayStatus.tsx`, `client/features/backup/BackupPanel.tsx`
- Radix Collapsible; **the heading holds the trigger** (`<h2><Trigger>`), so the title is what is pressed and named, with
  `aria-expanded`. Chevron ▾ open, ◂/▸ folded by direction. Folded shows one summary line of facts in words, each
  isolated in `<bdi dir="auto">`. **Folded is hidden, never unmounted** when its content does work (D-809).
- Open state remembered per browser where it matters. Don't: a clickable `div`; colour as the summary.

### SideColumn box
Source: `client/features/side-column/SideBox.tsx`, `client/features/side-column/SideColumn.tsx`
- `SideBox` (D-636): an `<aside>` with a heading and a fold button, or, folded, a rail button (icon + count) — each with
  `aria-expanded` and a label. Each box remembers its own fold. The column is drawn only when it fits (D-625).
- Users: position feed, sessions, wait list, AI box. Don't: a box with its own chrome.

---

## 5. Specified, not built — UX-6B builds these from this text

When one is built, its entry moves to §3 (or §4) in the same diff; the doc test is red until it does.

### Toast
Planned: `client/design/Toast.tsx`
- **What**: the event channel of law 2 — «ذخیره شد», «ذخیره نشد: …» — replacing every inline save message app-wide.
  Field-level validation stays inline (`Field` `error`).
- **Where**: the bottom **inline-end** corner, by logical inset (`inset-inline-end`, `inset-block-end`): bottom-left in
  Farsi, bottom-right in English. Above the page, below a modal's top layer only if rendered outside it — a toast raised
  from a dialog must still be visible.
- **Lifetime**: success and info auto-dismiss after **4 s**; the timer pauses while pointed at or focused. **Errors
  persist until closed** (× with a label). Esc closes the focused toast.
- **Stack**: newest nearest the corner, older ones pushed away; at most three visible, the oldest dismissed first; the
  same message twice within its lifetime is one toast, not two.
- **Anatomy**: glyph + words (✓ / ✖ — never colour alone), optional one action. Ground `--bg-raised`, edge `--border-strong`,
  text `--text-primary`; an error's glyph in `--loss`. Radius `--radius`, padding `--space-2 --space-3`, `--text-sm`.
- **A11y**: `role="status"` (polite) for success; `role="alert"` for errors; never steals focus.
- **Motion**: slide/fade over `--motion`; with `prefers-reduced-motion`, appear and disappear without movement.
- **Don't**: carry information found nowhere else; announce a state that needs action (that is a badge).

### Settings category page
Planned: `client/features/settings/SettingsCategories.tsx`
- **Layout**: a nav column at the inline-start (right in Farsi) and the content pane beside it; below the app's minimum
  width the nav stacks above. Each category: an icon (drawn, `aria-hidden`) + its name; the current one `aria-current="page"`
  and a ground step — not colour alone.
- **Search**: a box at the top of the nav (`dir="auto"`) filtering by setting label; categories with no match dim, a
  match is highlighted in the pane; empty result says so.
- **Save**: **one save button per category**, disabled while nothing changed; result reported by Toast. Secrets (tokens,
  keys) keep their own show-once save inside their category.
- **Dirty guard**: leaving a category with unsaved changes asks «ذخیره نشده — بروم؟» (same Dialog question pattern as §3).
- Keyboard: nav items are a list of links/buttons, arrows not required; the pane's first field after the heading.
- The categories themselves are UX-6B's owner ruling, not this document's.

---

## 6. Page patterns

- **Day view**: toolbar → month header → «وضعیت روز» accordion (§4) → day tabs (Gregorian + Jalali, today's rule) →
  cards in `CardShell` rows, single column ≤ `--column-max`; side column beside it when it fits; panels from sticky bars
  via `BelowBar`.
- **Settings**: today one long column of sections; UX-6B makes it §5's category page.
- **Stats page (STATS-1)**: the equity-over-time chart is the flagship. **Charts are LTR in both locales**, Latin
  digits, axes labelled with units (`R`, `%`, `USD`), **n on every cell or tile**, below the minimum n a muted «نمونه کم»
  with no value; no dual y-axes, no pies; a chart's title is the question it answers; charts consume analytics reads
  (ANALYTICS-1) and compute nothing. Chart internals are on the CSS lint allowlist (`charts/` path).
- **Simulator**: every SIM view wears the `--practice` band and transport bar; the journal never does — the hue says
  "this is not the real journal", the words say it too.

---

## 7. Accessibility bar and the visual matrix

- Contrast: `contrast.test.ts` — every ink × every ground (6 grounds), both themes, ≥ 4.5:1 except the pinned §8 list;
  `tokens.test.ts` — controls' edges, tags, star, focus ring, today mark at 3:1; quiet tones' saturation.
- Keyboard: every control reachable; one focus ring; Esc closes modals and tooltips; the shortcuts of CLAUDE.md UX rule 2.
- Every icon-only control has an accessible name and a tooltip (`IconButton`, `InfoHint`, `SideBox`).
- `prefers-reduced-motion` zeroes `--motion*`; the skeleton holds still.
- **The matrix** {fa-RTL, en-LTR} × {dark, light} is the target. Today Playwright runs every spec twice — `e2e`
  (English, LTR) and `e2e-rtl` (English text in an RTL document, D-153, checked by `rtl.setup.ts`) — with the theme
  pinned dark; `theme.spec.ts` emulates light where light is its subject, and `language-toggle`/`bidi` cover Farsi
  text. Geometry specs (`card-actions-geometry`, `card-header-chip`, `day-header-rows`, `ux6a`, …) hold layout in both
  directions. There is **no screenshot suite and no greyscale pass** — §8 Q12.

---

## 8. Decisions for the owner (drift between code and v0, and shortfalls found)

The code is what ships today. Nothing here was changed by DS-1.

| # | Topic | Code (fact) | v0 said | Options |
|---|---|---|---|---|
| Q1 | Type scale | 11 · 13 · 15 · 19 · 24 · 30 | 12 · 13 · 14 · 16 · 20 · 24 · 32 | keep code (and amend v0's line) · move to v0 (visual change everywhere) |
| Q2 | Weights | 400 · 500 · 600 (500 in 25 sheets) | two per screen (400, 600) | keep three · fold 500 into 400/600 |
| Q3 | Fonts | Vazirmatn for both scripts; one leading 1.5 | Inter for Latin + Vazirmatn; Persian leading 1.7 | keep · add Inter (a font file + a token) · a Persian leading token |
| Q4 | Radii | 2 px / 4 px | 6 px / 10 px | keep · adopt v0 |
| Q5 | `--radius-md` | used in `day-review/DayReview.module.css:91`, **never defined** → renders square | — | define it · point at `--radius` · remove the line (square stays) |
| Q6 | Spacing scale | no 64; nothing at 2 px | `4 8 12 16 24 32 48 64` | keep · add `--space-16` when first needed |
| Q7 | Off-scale spacing | `2px` in ~20 gaps/paddings (Sidebar, DayTabs, Stepper, chips…); `1px` AiChat; `3px` MoodControl; `20px` Tags; `0.1rem`/`0.15rem` CardShell; `0.85em` Money, `0.5rem` Stepper font | 4-px grid | a `--space-half` (2 px) token, converting with no visual change · round to the grid (visual change) · leave |
| Q8 | Missing v0 tokens | no `--accent`, `--warn`, `--info`, `--band`, `--chart-1…6` | listed | add with STATS-1 (charts) · never `--accent` (code chose a neutral ring — law 8) |
| Q9 | Light backdrop | `--backdrop` is the same ink dim on paper | — | keep · a lighter paper dim |
| Q10 | Contrast shortfalls (dark) | `--text-faint` on `--bg-raised` 3.98, on `--bg-hover` 3.98, on `--bg-raised-hover` 3.26; `--text-secondary` and `--mood-low` on `--bg-raised-hover` 4.03; `--loss` 4.33 and `--practice` 4.38 on `--bg-raised-hover` | AA on every pair | lighten `--text-faint` / darken `--bg-raised-hover` · accept on hover grounds |
| Q11 | Contrast shortfalls (light) | `--text-faint` 4.34, `--profit` 4.29, `--loss` 4.45 on `--bg-hover`; `--profit` 4.45 on `--bg-raised-hover` | AA on every pair | deepen `--jade-deep`/`--clay-deep`/`--paper-600` · lighten `--bg-hover` |
| Q12 | Visual tests | no screenshot suite, no greyscale (monochrome) pass, no axe-core; the light theme and Farsi text are not a full run | Playwright screenshots × {fa-RTL, en-LTR} × {light, dark} + greyscale + axe | add (axe is a dependency) · keep geometry specs only |

Each answer edits this table into a rule (and `tokens.css` where it says so), with its test in the same diff.
