# UI_DESIGN_SYSTEM — the design system of HAMRAH-JOURNAL

**Binding**, like `SPEC.md` (DS-1, 2026-10-29, D-816). Read it before any session that touches `client/`.
**Derived from the code that exists** — `client/design/` (the shelf), `client/design/tokens.css` (the tokens) and the
patterns the features share. Where the code and the August v0 (`docs/specs/UI_DESIGN_SYSTEM_v0_2026-08-29.md`, history)
disagree, **the code is the fact**, and the disagreement is a row in §8 for the owner — never resolved in passing.

Enforced, not only written: `client/design/palette-use.test.ts` (no colour outside `tokens.css`),
`logical-properties.test.ts` (no physical left/right), `contrast.test.ts` and `tokens.test.ts` (contrast, every theme),
`money-colour.test.ts` (a money colour only where money is meant, THEME-1),
`design-system-doc.test.ts` (§3 is exactly the shelf; §4 sources exist; nothing in §5 is built),
`icons/no-inline-svg.test.ts` and `icons/registry.test.ts` (an icon is drawn in the pack and reached through its one
door, ICON-1).
**Changing a rule here is an edit to this file in the same diff as the code** — the doc test makes the shelf half of
that mechanical.

---

## 1. Character and laws

**A calm instrument — never art direction tied to P&L.** Closer to accounting software than to a trading terminal: the
app looks the same on a red day and a green day. No celebration, no alarm, no pulsing red, no confetti. Excitement is the
enemy of the behaviour this journal exists to build. Density is medium-high (UX rule 9: a journal is read by scanning);
motion is felt, not seen (120–200 ms, none under `prefers-reduced-motion`). **Three motions are sanctioned, and only
three.** Two are slow, each a state he must not lose sight of, each still under reduced motion: today's cell breathing on the calendar
(FIELD-3, D-639; its text the weekday since UX-14 item 1, D-1198), and **a plan whose order is in MetaTrader breathing** — its row's ground to the hover ground and back,
3.5 s each way, nothing brighter than a row he points at (UX-11 item 16, D-1065) — the same breath on **a #trade whose
position is open there now**, its pulse in its chip (UX-13 item 3, D-1165): one motion, one meaning, "live in MetaTrader". The
third is **the day's clock's seconds** (CLOCK-1, his ruling of 2026-11-23 15:40; D-1168): its second hand steps once a second —
a step, no transition, never a sweep; none under reduced motion (the hand is not drawn) and none on a played clock (the
simulator's time moves in whole minutes); its minute hand steps once a minute. **A filled plan, its closed trade and
that trade's results wear their outcome** — the theme's profit or loss at 10 % under the card, as the calendar tints a day
(UX-11 item 17, his request; UX-13 item 2, D-1151); the words beside it say the figure — the plan's line, the trade's outcome
line (and in «فشرده» its «خالص»), the result's own amount — and a veiled day shows neither (law 1).

The laws, each binding — and §9's «Speed and precision» (S1–S6, P1–P6), the acceptance rules every UI session inherits:

1. **Redundancy — colour is never the only channel.** Profit/loss, a rule kept or broken, a mood, a state: colour plus at
   least one of sign (`+`/`−`), glyph (✖ ⚠ ✓), position, or words. A screen stripped to grey must still read. (D-140)
2. **Badges are states, toasts are events.** Anything that asks for action is a persistent mark that survives a reload;
   a toast only reports an action just completed and never carries information found nowhere else. **A tip is neither**:
   it is the mentor's voice (MENTOR-1B) — inline in its slot, or his window in the screen's corner — §4 «Tip».
3. **Numerals are Latin** in both locales (UX rule 5) — tabular where they align (`.tabular`). Persian digits only inside
   prose a model wrote.
4. **4-px grid.** Space comes from the `--space-*` scale (§2.3); the 2-px ones get `--space-hairline` (§8 Q6–Q7, DS-2).
5. **Logical CSS properties only.** `inline-start/end`, `block-start/end`; direction is set once on `<html dir>`.
   Mirroring exceptions: charts, numeric inputs and prices, reference ids (`#N-7K3QM`), code/hashes, clock times. A
   kind's name is not one: it takes its own direction (`dir="auto"`, UX-11 item 5).
6. **WCAG 2.1 AA on every theme**: text ≥ 4.5:1, a non-text boundary or indicator ≥ 3:1, measured from `tokens.css` in
   CI — never eyeballed. Full keyboard operation with the one focus ring (`--focus-ring`, 2 px, never removed).
7. **Semantic tokens only in components.** The raw palette lives one layer down; a component never names it.
8. **Profit and loss are the only saturated colours** — dark's and light's character. Every other tone (a rule kept,
   news, a heated mood, practice) is held by `tokens.test.ts` to at most half of `--profit`'s saturation, in every theme.
   **A theme of its own chooses its colours, the meaning colours included** (THEME-1, the owner's ruling of 2026-11-19,
   D-1021): «طلوع»'s loss is his chart's gold and what says no its stop red. **Two limits hold in every theme, and no
   theme may break them**: law 6 (AA on every surface) and law 1 (a loss keeps its sign and its words). **A plan's three
   prices wear his chart's hues** — at the kinds' calm in dark and light, exact in «طلوع» (`--price-*`, UX-12 item 10, D-1109).

---

## 2. Tokens (single source: `client/design/tokens.css`)

Two layers: raw palette → semantic names. Three themes, one list (`shared/theme.ts`): dark is `:root`; light is
`:root[data-theme='light']`; «طلوع» (Sunrise, THEME-1) is `:root[data-theme='sunrise']` — his MetaTrader chart's colours.
`main.tsx` writes `<html data-theme>` before first render: the stored choice, else `prefers-color-scheme`, which can ask
only for dark or light — «طلوع» is his choice or nothing. With no script the app is dark. `theme.test.ts` holds the list
and the blocks equal; every token a theme must say is said by its own block (`tokens.test.ts`'s parity).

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
| `--border-control` / `-hover` | an input's edge (SC 1.4.11, 3:1) | `#786e60` / `#a59b91` | `#8a8172` / `#5f5849` | Field, SelectMenu… |
| `--text-primary` | body text | `#ede7dd` | `#241f19` | everywhere |
| `--text-secondary` | secondary text | `#a59b91` | `#6f6656` | 88 sheets |
| `--text-faint` | recessive but readable text | `#968c7c` | `#716759` | 18 sheets |
| `--text-disabled` | an inactive control only (WCAG-exempt) | `#6e665b` | `#938a7b` | 7 sheets |
| `--voice-off` | a voice switched off — the `Speaker`'s off ink, one step under faint, ≥ 3:1 on page, rail, surface and raised (DESK-NOTIFY-1, D-1096; never `--text-disabled`, which fails 3:1) | `#7a7266` (`--ink-375`) | `#8a8172` (`--paper-550`) | Speaker |
| `--profit` / `--loss` | money up / down — with a sign, always; only in the money sheets (`money-colour.test.ts`) | `#5fbfa0` / `#da886c` | `#1e765b` / `#b6421f` | Money, day tabs, month header, the context chips |
| `--danger` | what says no: an error, a refusal, a ✖ row, the danger button, a failed piece, the mood gate, a widened stop (THEME-1, D-1022) | = `--loss` | = `--loss` | 44 sheets |
| `--link` | a text link — declared only by a theme that colours its links («طلوع»); elsewhere each link keeps its own tone (`var(--link, …)`) | — | — | 4 links |
| `--compliance-within` | a rule kept (D-222) | `#96ab87` | `#516a3e` | stamps, verdicts |
| `--news` | a news day (WRAP-2) | `#b3a68e` | `#69563a` | day edge, «خبر» badge |
| `--mood-steady` / `-heated` / `-low` | mood tones (FIELD-1F) | olive / `#b4978e` / secondary | olive / `#82584a` / secondary | MoodControl |
| `--caution` | a ⚠ gate row (GREEN-3) — never the loss colour, never `--danger` (`tokens.test.ts`) | `#b4978e` | `#82584a` | `GateLine` (plan form, send dialog) |
| `--practice` | the simulator, and only it (SIM-3, D-758) | `#b692b0` | `#7a4a70` | TransportBar, SimShell, DayPicker |
| `--chart-balance` / `-equity` / `-peak` | the equity chart's three lines (STATS-1A, D-900) — solid, dashed, dotted | = `--text-primary` / `-secondary` / `-faint` | follow | `stats/charts/` |
| `--chart-limit` | the chart's R31 (long dash) and R30 (one level per day) lines — never a money colour | = `--caution` | follow | `stats/charts/` |
| `--chart-grid` | the chart's hairlines | = `--border` | follow | `stats/charts/` |
| `--chart-block-a` / `-b` | the outcome bar's two alternating blocks — apart by lightness, never by hue alone (D-1022) | = `--chart-balance` / `--chart-equity` | follow | `Segment.module.css` |
| `--kind-analysis…live` | card-kind chips (registry-named) | 7 low-chroma hues (`#live`'s the yellow-green gap, LIVE-1) | deepened | CardShell `--kind-accent` |
| `--tag-*` (8) | his tag chips' border and dot, never text (3:1) | palette hues | deepened | Tags |
| `--star` | ★ on a starred card | `#c8a45c` | `#7a5a1e` | card marks |
| `--price-entry` | an entry price, wherever one is named — his chart's gold (UX-12 item 10, D-1109), with its mark «E» | `#d6bf5a` (`--maize`) | `#74621a` (`--maize-deep`) | PlanPrices |
| `--price-stop` | a stop price — the value of `--danger` by design, a token of its own so the two may part; «SL» | = clay | = clay-deep | PlanPrices |
| `--price-target` | a target price — his chart's lime green, never jade (green is profit's, D-031); «TP» | `#7cc47c` (`--fern`) | `#2a702a` (`--fern-deep`) | PlanPrices |
| `--text-mark-amber` / `-olive` / `-rust` | his three colours on a card's words (READ-1, D-913) — text, 4.5:1 on surface and raised | = `--amber` / `--olive` / `--rust` | = their `-deep` | MarkedText, FormatBar |
| `--focus-ring` | the one focus ring | `#ede7dd` | `#241f19` | `:focus-visible` |
| `--accent-fill` / `--on-accent-fill` / `--accent-fill-hover` | primary button | bone / ink / `#fffaf2` | ink / paper / `#3c342a` | Button |
| `--today-mark` | the rule under today's tab (3:1) | faint | faint | DayTabs |
| `--mark-stroke` / `--mark-fill` | the logo's hollow / filled bar | primary / gold | primary / gold | Mark |
| `--clock-gold` | the day's clock's gold — its minute hand, its four batons at 12 / 3 / 6 / 9 and the LED's lit digits (CLOCK-1, D-1167); ≥ 3:1 on the dial and the page, every theme (`tokens.test.ts`); a played clock reassigns it to `--practice` on the clock's root; «طلوع» = the mark's gold, never `--mt-gold` (its loss) | = `--mark-fill` | `--gold-deep` `#a07a2c` (his Q3 = A; the brand gold is 2.22:1 on paper) | DayClock |
| `--day-off` | a market-closed day (mix of faint) | — | — | calendar strip |
| `--heat-profit-1…5` / `--heat-loss-1…5` / `--heat-flat` | a day's result on «نقشهٔ عملکرد» (HEATMAP-1, D-1233): `--profit` / `--loss` at 20 · 38 · 56 · 76 · 100 %; flat, `--text-faint` at 30 % | — | — | `client/features/journal/heatmap/` only |
| `--ground-profit` / `--ground-loss` | a filled plan's ground by its trade's net (UX-11 item 17, D-1065): `--profit` / `--loss` at 10 % — the largest whole share at which every ink holds 4.5:1 on it, every theme (`contrast.test.ts`); the calendar keeps its 16 % | mix | mix | CardShell `ground` |
| `--scrim` | wash behind media controls (mix of page) | — | — | ImageStrip, ReadShot |
| `--backdrop` | dimming behind a modal / narrow sidebar | `rgb(10 9 7 / 70%)` | `--paper-900` at 32% (D-826) | Dialog, Sidebar |
| `--bg-media`, `--scrollbar-thumb`, `--scrollbar-track` | aliases | rail / border-strong / surface | follow | images, `html` |

**Raw palette** (never in a component): ink ramp `--ink-50…900`; paper ramp `--paper-50…900` (light only); navy ramp
`--navy-50…900` and his chart's colours `--mt-teal`, `--mt-gold`, `--mt-red`, `--mt-blue` (+ `-hover`), `--mt-green`
(«طلوع» only); the money pair `--jade`/`--clay` (+ `-deep` for paper); quiet tones `--olive`, `--amber`, `--rust`,
`--orchid` (+ `-deep`); `--gold` (+ `-deep` for paper — the clock's alone); a plan's entry and target `--maize`, `--fern` (+ `-deep`), `--mt-lime` in «طلوع». A new tone takes the one hue gap left, ≤ half jade's saturation, and a `tokens.test.ts`
row.

**«طلوع»** (`:root[data-theme='sunrise']`, THEME-1, D-1021). Its ground is his chart's navy (`6,6,30`); his rulings in
planning place the chart's other colours. Measured on its six grounds, the weakest ink is the red at 4.63:1.

| Token | «طلوع» | From his chart |
|---|---|---|
| `--bg-page` · `-rail` · `-surface` · `-raised` = `-hover` · `-raised-hover` | `#06061e` · `#09092a` · `#0d0d33` · `#15153f` · `#1c1c45` | background `6,6,30`, lifted in its own hue |
| `--border` · `-strong` · `-control` · `-control-hover` | `#25254f` · `#3a3a6a` · `#6a6e9c` · `#acaec2` | navy steps — his black grid is invisible on navy |
| `--text-primary` · `-secondary` · `-faint` · `-disabled` | `#ffffff` · `#acaec2` · `#9496ad` · `#5d618a` | foreground white |
| `--voice-off` | `#6a6e9c` (`--navy-450`) | the control border's step (3.57:1 on raised) |
| `--profit` / `--loss` | `#26a69a` / `#ffd700` | rising teal / falling Gold |
| `--danger` | `#ef5350` | the ask line and stop levels |
| `--accent-fill` (+ `-hover` `#b9cdf5`) · `--focus-ring` · `--link` · `--star` | `#9cbaf0` | the last-price line |
| `--price-entry` · `--price-stop` · `--price-target` | `#ffd700` · `#ef5350` · `#32cd32` | clrGold (this theme's loss too: «E» tells them apart) · the stop levels' red, for clrRed reads 4.04 on the raised hover ground · clrLimeGreen |
| `--chart-balance` · `--chart-block-a` / `-b` | `#56ba84` · `#ffffff` / `#56ba84` | the line chart |
| `--caution`, the quiet tones, the kinds, the tags, `--mark-fill`, `--clock-gold` | dark's own values | — |
| `--backdrop` | `rgb(2 2 12 / 70%)` | — |

### 2.2 Type

| Token | Value | Use |
|---|---|---|
| `--font-ui` | `'Vazirmatn', system-ui, sans-serif` | everything — one face for Persian and Latin, self-hosted (400/500/600 woff2) |
| `--text-xs` | 11 px (0.6875rem) | timestamps, labels, counts — 67 sheets |
| `--text-sm` | 13 px | secondary text, kind chips — 60 sheets |
| `--text-base` | 15 px | body |
| `--text-lg` | 19 px | day heading |
| `--text-xl` | 24 px | the balance figure |
| `--text-2xl` | 30 px | account name (unused in CSS today) |
| `--weight-regular/medium/semibold` | 400 / 500 / 600 | |
| `--leading-tight` / `--leading-body` | 1.25 / 1.5 | |

Numbers that align use `.tabular` (`tnum`). `html { font-size: 16px }` fixes the rem.

### 2.3 Space, radius, elevation, layout, motion

- **Space** (4-px base): `--space-1` 4 · `-2` 8 · `-3` 12 · `-4` 16 · `-6` 24 · `-8` 32 · `-12` 48; and `--space-hairline`
  2 px, the one step under it, for a gap or padding between parts that belong together (§8 Q6–Q7; `spacing.test.ts`).
- **Radius**: `--radius-sm` 2 px (focus ring, small controls), `--radius` 4 px (boxes, buttons), `--radius-md` = the card
  radius (`var(--radius)`, §8 Q5), `50%` for dots.
- **Elevation**: none as shadows. Depth is a ground step (`--bg-surface` → `--bg-raised`) and, for a modal only,
  `--backdrop`. The only `box-shadow`s are inset rules (`--news`, `--today-mark`).
- **Layout**: `--column-max` 600 px; side feed `--feed-inline-size` 260 px, drawn only with `--feed-room` 280 px spare
  (measured, not a breakpoint — D-625); a card's thumbnail `--thumb-inline-size` 9 rem.
- **A nested row** (`[data-nest='1'|'2']`, LIVE-1 AMENDMENT A 4): inside a card drawn under another, the type steps down
  one place on the scale — `--text-base` 13 px, then 11 px; `--text-sm` and `--text-lg` with it — and the thumbnail to
  7.25 rem, then 5.75 rem. The scale's own values: nothing is off it.
- **Motion**: `--motion-fast` 120 ms, `--motion` 200 ms, `--ease-out`; both 0 under `prefers-reduced-motion`. The two slow
  breaths of §1 run on their own clocks — today's cell 3 s (`today-pulse`), a live plan's or live trade's ground 3.5 s
  each way (`card-breathe`) — only under `prefers-reduced-motion: no-preference`; under `reduce` each is a still mark. The
  clock's second hand steps on its own tick (`useSecondNow`, on the whole second), with no transition; under `reduce` it is
  not drawn (§1's third motion).
- **Icon sizes** (ICON-1, `client/design/icons/sizes.ts`): `feed` 12 px (the position feed's lines) · `glyph` 14 px (a
  button's, a rail's, a mood's) · `bar` 16 px (the toolbar's, Settings' categories) — written as the `<svg>`'s own width
  and height; `css` has none, the caller's class sizes it (the copy, paste and bin buttons, sized by their text).

---

## 3. Components — the shelf (`client/design/index.ts`)

Each entry: anatomy · states · keyboard · RTL · do / don't. The `Source` / `Exports` lines are read by the doc test:
every export of the shelf is here, and nothing here is missing from the shelf.

### Button
Source: `client/design/Button.tsx` · Exports: `Button`
- Anatomy: one `<button type="button">`, label as children. Variants `primary | secondary | ghost | danger`, sizes
  `sm | md | line` (rule 12 — never booleans). **`line`** (UX-11 items 12 and 20, D-1081) is a `ghost` inside a sentence:
  the line's own type and ink, no height, padding or weight of its own — the automatic link's «برداشتن», the routine's
  quiet «شروع آیین»; the pointer still finds it by the ghost's hover ground, the keyboard by the one focus ring. Primary = `--accent-fill` (bone on ink, ink on paper). An optional `icon` draws one
  of the pack's icons («Icon» below, `aria-hidden`) before the words, which still name it — the rocket beside «متاتریدر»
  (UX-11A2 item 7, D-1035).
- States: hover (each variant its own step), `:disabled` — and `aria-disabled="true"`, the same look and no hover, for a
  press that must keep its focus, or stay in the Tab order so its tooltip can say why (the Lightbox's ends; the sidebar's
  calculator off a journal, D-1069) —
  `:active` press (1 px, global), focus ring.
- Keyboard: native. RTL: nothing to mirror. Do: one primary per dialog. Don't: colour a button to mean profit/loss.

### IconButton
Source: `client/design/IconButton.tsx` · Exports: `IconButton`
- Anatomy: a `Button` (`ghost`, or `danger` by `tone`) size `sm`, a 14-px icon of the pack («Icon» below; the same as
  `Button`'s `icon` since UX-11A2; `edit` pencil, `delete` trash;
  `show` / `hide` eye and `copy` for a secret, D-846; `detach`, a broken link, to take a card out from under another,
  LIVE-1; `like` / `dislike`, one thumb turned over, his two answers to a tip, MENTOR-1B), inside a `Tooltip`. `label` is required: it is the `aria-label`
  and the tooltip text (D-813).
- **The day's filter** (FIELD-1D; UX-11 items 9 and 10, D-1070; UX-12 item 9, D-1110): `filter`'s strip of chips under the bar
  (`BelowBar`, `FilterStrip`), `--text-xs`, two rows at 1280 and four at most at 390 — the kinds and «پلن‌های فعال» (the open
  plans, one choice of the kinds' group, in the day's order), «ستاره‌دار», and **his tags with «بدون برچسب» behind one press,
  «برچسب (N)»**: folded as the strip opens unless one of them is chosen, and opening them is not a choice. «پاک کردن فیلتر» only
  while a filter is on. **Each choice is a box and a name, and one choice closes the strip** — the box adds or takes it away,
  the name (aloud «فقط …») keeps it alone, clearing clears; the focus goes back on «فیلتر», a second choice is a second open.
  **While a filter is on, one line at the bar's own foot says so** (`FilterLine`, `data-filter-line`): «فیلتر: پلن · پلن‌های فعال ·
  #بریک‌اوت — 3 از 14 ×» — a row of its own (`order: 1`, the bar's whole width), so it stays in view as the cards scroll and an
  unfiltered day's bar is no taller; the names are clipped before «N از M» and × are. Esc wherever the focus is,
  and a press outside, close it (`useDismiss`, a hook of the shelf's: a document press outside the given elements, an
  Esc heard on its way down unless it is a modal's, a menu's or a list box's, so a tooltip never costs a second Esc —
  also the tag form's emoji box); the focus goes back to «فیلتر» only when it was the panel's (`focusIsWithin`).
- The day's bar (UX-10A item 3, D-1015): `filter` (a funnel), `foldAll` / `unfoldAll` (two chevrons closing on a line,
  opening from it), `sync` (two turning arrows), `newestFirst` / `oldestFirst` (the widest line where the newest card is) —
  each named by the words its text button had, so a screen reader and a spec find it as before. **The day's density is
  one control of three** (UX-11 item 15, D-1064): a `role="group"` named «نمای کارت‌ها» holding `compact` (four even lines,
  «فشرده») · `foldAll` · `unfoldAll` — most dense to least, a `--space-hairline` apart — each `aria-pressed` for the
  density in force, which wears `--bg-raised` and the primary ink (a fill as well as the ink); one press each. **The bar
  is one row at 1280** (UX-11 item 32, D-1080): the picker, the density group, `filter`, the order, `sync` — the picker's
  digits are **key tips** (out of flow on each button's top edge at its end, shown while the picker holds the focus after
  `N`, or under the pointer; still spoken in each name), and «حذف همه» is at the day's foot, above its bin. It may wrap
  while «جای‌گذاری کارت» shows, in a window under ≈ 790 px, and at phone width. `back`, an arrow to the
  start edge, at the head of every bar but the journal's (item 5); `chart`, a price line over its axes, «نمایش روی چارت»
  beside an open plan's ★ (item 9, `aria-pressed`) — on from a plan's first save while Settings → «ژورنال»'s «پلن تازه روی
  چارت نشان داده شود» is on (UX-11 item 28, D-1051); **partly** (`aria-pressed="mixed"`, `data-chart-lines="partly"`, the
  lower half filled, the tooltip naming the lines drawn) while one of the plan's lines is switched off in «پنل پلن‌ها»
  (UX-11 item 3, D-1067) — still the plan's one switch: partly → off keeps his set, on again draws it. The `chart-lines`
  module's, placed by core through its slot (`client/app/chartLinesSlot.ts`).
- **A place as an icon** (UX-11 items 24 and 25, D-1069): given `href`, it is an `<a>` in the same ghost `sm` look inside the
  same `Tooltip` — the browser's own link behaviour kept — and `current` marks the page on screen (`aria-current="page"`,
  the surface's ground and the primary ink, as the sidebar's list marks a name). Users: **the sidebar's tools** — one
  `role="group"` row «ابزارها» under the list of names, above «یادآورها»: `monitor` «متاتریدر» · `calculator` «محاسبهٔ حجم»
  (a button; off a journal `aria-disabled`, its reason the tooltip's `hint`) · `databaseBackup` «پشتیبان» · `gear`
  «تنظیمات», in that order, each named by its page's title; and `archive` «حساب‌های بایگانی‌شده» in «حساب‌ها»' bar,
  always shown. Put away, the row is `inert` with the rail; at phone width it is in the drawer.
- `size`: `action` (the default, a `Button` `sm`) or `mark` — the ★'s own 1.25rem box, no padding, for a toggle beside
  it on a card's header, so that header is no taller than any other (UX rule 9); on is a fill behind the glyph as well
  as the ink. Its styles are `IconButton.module.css`. Users: `tack` on every card (§4 «A tacked card»), `chart` on an open plan.
- `badge`: what a control must still say beside its glyph — the filter's dot while on (its «N از M» is the line's, D-1110). `hint`: a second
  line in the tooltip, under the name, where a text button had a `title`.
- Fits the fixed action slots (UX-1 rule 1, D-762). Keyboard: Tab stop, tooltip on focus. RTL: every glyph is symmetric
  or round, but `back`, which points along the line and is turned over on an RTL page.
- Do: every row's edit/delete is this (`icon-actions.test.ts`). Don't: a text «ویرایش»/«حذف» button; an icon without label.

### Icon (the pack)
Source: `client/design/icons/Icon.tsx` · Exports: `Icon`
- **Every icon of the app is here, and only here** (ICON-1, D-1049): `client/design/icons/` — one file per icon under
  `drawings/` (its frame and its paths), one typed registry of names (`registry.ts`), `Icon`, the emoji glyphs by name
  (`emoji.ts`), and `index.ts`, **the only import path** for the rest of the client. An `<svg>` drawn anywhere else
  fails `icons/no-inline-svg.test.ts`, but the named drawings that are not icons — the logo (`Mark`) and «آمار»'s charts
  with their legend swatches; so does an import past `index.ts`. `icons/registry.test.ts`: a name with no file, or a
  file with no name, fails.
- Anatomy: `<Icon name size className? label? data-…>` — the drawing in its frame, a size of the scale (§2.3),
  `currentColor`; `aria-hidden` unless given a `label` (then `role="img"` and that name). A glyph never names its
  control: `IconButton`'s `label` does.
- **The drawing standard** (every new icon): a 24-unit grid, a 2-unit stroke, round caps and round joins, no fill but
  where a part is solid (the half-filled circle); symmetric or round where it can be. **Mirroring**: only an icon that
  points along the line of text is turned over on an RTL page — `back` (its `mirrors`); the side box's chevron is
  turned by `SideColumn.module.css`. Everything else is drawn the same in both directions.
- **Where a new drawing comes from** (his ruling, 2026-11-20): drawn here, or a path copied from **Lucide** (ISC licence,
  permissive — C8) into its own file, with Lucide's notice kept in the pack beside it; never an icon dependency at run
  time. The first six (UX-11 items 24–26, D-1069): `monitor`, `calculator`, `databaseBackup`, `gear`, `archive`,
  `circleAlert` — lucide-static 0.460.0, unchanged, each file naming its source; the notice is `icons/LUCIDE_LICENSE`.
  The seventh the same way: `mousePointerClick`, «از پنجره» (SHOT-1 part A, D-1083). The eighth and ninth: `volume2` /
  `volumeX`, a voice on and off — the `Speaker`'s two faces (DESK-NOTIFY-1, D-1096). `expand` (D-1112) and `tack` (`pin`,
  under the code's own word, D-1118) the same way. **`pause` and `play`** (PAUSE-1, D-1122): Lucide again — `play`'s polygon
  written as a path, its same points, for the pack draws only paths, circles, rects, ellipses, lines and groups; a media mark,
  drawn the same in both directions. **`stop`**, a filled square, is drawn here: the pack's `square`, an outline, keeps its one
  meaning, "a position closed". **`bookmark`** (CHART-1, D-1133): Lucide again, unchanged — «بعد از امروز بماند» on a
  chart level of his, never "pin" (the plans panel's word). **`activity` and `unplug`** (UX-13 item 3, D-1165): Lucide
  again, unchanged — a #trade's position open in MetaTrader now, and its state that cannot be told, in its kind's chip.
  **`search`** (SEARCH-1, D-1177): Lucide again, unchanged — «جست‌وجو»'s magnifier, first in the top bar's end slot.
  **`moved`** (FEED-MOVE-1, D-1184): Lucide `arrow-up-down`, unchanged, under the code's own word — a card he moved in its day's list, beside its time.
  **`zap`** (FAST-PLAN-1, D-1213): Lucide again, unchanged — «پلن سریع», beside its kind in the day's bar, with no label.
- **How one is added**: its file `drawings/<name>.tsx` (the name says what is drawn), its line in `registry.ts`, and the
  gallery shows it at every size — `#/dev/icons`, the development app only, never in his journal's navigation.
- **Older drawings kept as they were** (ICON-1 changed no drawing; for his ruling, left as they are): the 16-unit sets —
  the (i) at 1.5 without round joins, the copy / tick / bang sheets at 1.5, the paste board at 1.3, Settings' seven
  category icons and the day's bin with the stroke on the path (`frames.ts`); three 24-unit rails without round joins
  (the position feed, the sessions, the waiting list); two that point right in both directions (the impatient mood's
  fast-forward, the feed's «position opened» arrow); and two near-twins of `show` / `hide` on the balance tile
  (`showTwin` / `hideTwin`: 3.5 where they have 3.6, the slash the other way). The emoji glyphs (👍 👎 🤷 and the
  context questions') stay emoji.
- Don't: an `<svg>` in a feature; an import of `design/icons/<file>`; a drawing changed in passing — a change of drawing
  is its own diff.

### Speaker
Source: `client/design/Speaker.tsx` · Exports: `Speaker`
- **A voice: one face for every switch that turns a notice or a sound on or off** (DESK-NOTIFY-1, his rulings of
  2026-11-23 15:23 and 2026-11-24; D-1096): "the same faint speaker icon, on and off (off a little fainter)". Anatomy:
  a 14-px (`glyph`) icon in a 24-px (`--space-6`) box, no border, **no fill behind it** — `volume2` in `--text-faint` while
  the voice is on, `volumeX` in `--voice-off` (one step fainter, ≥ 3:1) while it is off; pointed at, `--text-secondary`;
  the one focus ring. The glyph alone says the state; the ink only quietens it.
- **Icon only.** `label` — what it voices, the same in both states — is the accessible name and the tooltip's first line;
  `hint` — the state and what a press does — the tooltip's second line. **`aria-pressed="true"` means the voice is on**,
  for every speaker. `voice` is its `data-voice` marker. One press flips it; what the press writes is the caller's.
  `onToggle` is handed the click, so a speaker on a `<summary>` cancels it and never opens or closes the run (D-1137).
- A thin composition of `Tooltip` and `Icon`, as `IconButton`'s `mark` is — not a variant of it (`mark` fills behind the
  glyph when pressed; a voice does not). Styles: `Speaker.module.css`.
- Do: every voice's switch is this (§4 «A voice: the speaker»). Don't: a word button or a checkbox for a voice; the bell
  for a voice (the bell is reminders and price alerts); `--text-disabled` for "off" (an inactive control, not a state).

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
- `TextArea` `size`: **`fixed`** (the default — `rows` high, the native handle his: the AI composer, the lesson form, the
  routine, the setup form, the wait box) · **`grows`** (a card's text, `BodyField`; UX-13 item 4, D-1163) — five lines at
  rest, today's height, then taller with each line he writes up to **80 % of the window**, and past that it scrolls inside;
  the handle sets it by hand within the same limits. A browser without `field-sizing` keeps its `rows` and the handle.
- Don't: a hint as a line under one box (it misaligns the row — D-814); `rtl` as a choice; a box that grows with no ceiling.

### ChipGroup (chip / stamp)
Source: `client/design/ChipGroup.tsx` · Exports: `ChipGroup`
- Anatomy: a `role="group"` of `aria-pressed` chip buttons, wrapping; single choice or none — pressing the pressed chip
  clears it. Selection is `aria-pressed` + fill, never colour alone.
- Stamps (a kept rule, a broker stamp, a news badge) are the same visual language read-only: words + a quiet tone.
- Don't: a multi-choice in this control (its own control if ever needed); a chip that editorialises («you oversized»).

### Toast
Source: `client/design/Toast.tsx` · Exports: `ToastProvider`, `useToast`
- **What**: the event channel of law 2 — «ذخیره شد», «ذخیره نشد: …» — what a press just did. `ToastProvider` once in
  `App.tsx`; `useToast()` → `say({ key, tone, text, action? })`. The rules are data in `toastQueue.ts` (unit-tested).
- **Where**: the bottom **inline-end** corner by logical inset (bottom-left in Farsi, bottom-right in English). Each open
  `Dialog` lends its own host element, so a toast raised over a modal is drawn inside the top layer and its × works.
- **Lifetime**: success and info leave after **4 s**; the clock stops while pointed at or focused. **Errors stay until
  closed** (× with a label). Esc closes the focused toast and never the modal under it. **One whose action is an undo stays
  fifteen seconds** (`UNDO_TOAST_MS`, P5's window — PLAN-DUP-1); no other takes a life of its own.
- **Stack**: newest nearest the corner; at most three, the oldest out first — the oldest that is not an error, so a
  failure is never pushed out unread; the same `key` within its life is one toast, refreshed.
- **Anatomy**: glyph + words (✓ / ✖ / •), at most one action. Ground `--bg-raised`, edge `--border-strong`, text
  `--text-primary`; an error's glyph `--danger`. Radius `--radius`, padding `--space-2 --space-3`, `--text-sm`.
- **A11y**: `role="status"` for success and info, `role="alert"` for errors; never takes the focus.
- **Motion**: appears with a fade and a small rise over `--motion`; leaves at once. Under `prefers-reduced-motion` it
  appears without moving.
- **Inline or toast (D-818)**: a toast reports the outcome of a press; what the outcome leaves behind is on the page.
  A line that tells him what to do next, or holds figures found nowhere else (export result, sync counts, a refusal
  explaining why nothing happened), is a state and stays inline. So are field validation (`Field` `error`), live
  figures and load errors. `client/design/no-inline-results.test.ts` holds it.
- **Don't**: carry information found nowhere else; announce a state that needs action (that is a badge).

### Tooltip
Source: `client/design/Tooltip.tsx` · Exports: `Tooltip`
- Radix Tooltip: opens on hover **and** focus (300 ms, 150 ms skip), closes on Esc and leave; `dir="auto"`; no portal,
  so it works inside a modal `<dialog>`. Child must take a ref (Button does).
- Don't: native `title=` for anything a keyboard user needs.

### Dialog (modal)
Source: `client/design/Dialog.tsx` · Exports: `Dialog`
- Anatomy: native `<dialog>` via `showModal()` (focus trap, inert page, top layer); title (ReactNode, `label` for the
  name), body, `footer`; the × first on screen at the title's start, **sticky** while the body scrolls. A `standard`
  modal's `footer` is an `ActionRow` (below), stuck to its foot while it scrolls (UX-11 item 23, D-1066); `chat`,
  `reader` and `viewer` dock theirs by their grid.
- Rules (FIELD-1A, D-574): Esc and × close every modal; **while `dirty()` says yes they ask «تغییرات ذخیره نشده — بسته
  شود؟»** first («بستن» keeps a card's draft, «ادامهٔ ویرایش» returns). **A click beside a modal never closes it.**
  `closeButton="none"` only on that question itself. Sizes `standard` (≤ 32rem) / `viewer` / `fitted` (its content's own width, up to the window) / `chat` (≤ 44rem ×
  80% of the window; its body fills it and scrolls inside — the «گفت‌وگو» panel, D-850; holding the #note's editor form,
  the window less a margin up to 48rem, UX-9) / `reader` (the whole window
  less a margin; the head and the docked foot stay, the page inside scrolls — the read screen, D-914).
- Don't: a hand-made modal; closing on backdrop click; losing typed text on close.

### ActionRow
Source: `client/design/ActionRow.tsx` · Exports: `ActionRow`
- Anatomy: a form's buttons (children, in the caller's order) and, above them, `message` — the line that belongs to
  them (a card form's refusal, `role="alert"`). Variants (rule 12): `ground` `dialog` (`--bg-surface`) | `page`
  (`--bg-page`), its host's own; `align` `end` (the default, every dialog's) | `start` (the day review, where its
  buttons always were).
- **Always in reach** (UX-11 item 23, D-1066): `position: sticky` to the foot of what scrolls — a standard modal's
  `<dialog>`, the window for a form in the page — a `--border` hairline above it and its host's ground under it, so
  nothing shows through. **Sticky, never fixed**: it keeps its place at the form's end, so at full scroll the last
  field ends above it. The buttons never wrap — one line at 390 px.
- Users: `CardFormFrame` (every card form, and with it the send dialog's «اصلاح»); `Dialog`'s `standard` footer; the
  day review (`ReviewForm`, `page`, `start`). The #note's editor docks it at its grid's foot (UX-9, D-1014): nothing
  scrolls there but the text, so the frame's layout turns its stickiness, padding and hairline off.
- Keyboard: nothing of its own — focus order, Enter, Ctrl+Enter and Esc stay the host's. RTL: logical properties only;
  `end` is the left in Farsi.
- Don't: `position: fixed` (it would lie over the last field); a second row of buttons in one form.

### CardShell (card header slot)
Source: `client/design/CardShell.tsx` · Exports: `CardShell`
- Anatomy: three columns — time (+ date note, broker stamp) · entry · balance rail (only on rows that moved it). Header:
  `[★ · tack · kind · meta · tag chips] [glance] [amount] [actions · «…» · chevron]`. The props' types are `cardShellTypes.ts`.
- **`glance`** (UX-12 item 10, D-1109): a kind's few figures, read while the card is **folded** and only then — on the header's
  row, right after the lead, while the lead's whole natural width, the figures and the corner fit it (`glanceFit.ts`, measured
  by `useGlanceFit`: never a breakpoint, never a truncation); otherwise a line of its own right under `fold.summary`, before
  `fold.lines` (its ending, its order, its offer). On hover the actions cover it from the corner as they cover the meta. The
  shell never asks which kind it has: today a #plan's three prices.
- **The kind is named, never hashtagged** (UX-11 item 5, D-1040): `kind` is a `KindChip` — the kind's id, its name in the
  language in force (Plan · Result · Trade · Note · Analysis · Live; in Farsi the forms' own words, پلن · نتیجه · معامله ·
  یادداشت · تحلیل · حین معامله) and its accent — from the registry's `kindChipOf`. `#plan` stays the exports' token
  (day.md, the AI packs), never drawn. The chip carries `data-card-chip={id}`: the specs find a card by it, never by words.
  A sentence that points at or counts a kind says its **noun** instead — English lower-case with its plural ("2 plans"),
  Farsi the label — so `#balance`'s chip reads «واریز/برداشت» and its sentences «واریز یا برداشت» (§137, his Q2, Q4).
- **The slot rule (WRAP-3-LIVE item 3, D-762; UX-1 item 1, D-362):** the kind chip and the time are reserved and never
  squeezed; the actions take **no width at rest** — absolute, anchored at the corner, reaching toward the chip only as far
  as it; what does not fit goes to «…» (`cardOverflow.tsx`, `actionFit.ts`), still mounted. The chevron's place is kept
  even with nothing to fold.
- RTL: the name is `<bdi dir="auto">` — Latin in English, his word in Farsi; the chevron glyph comes from
  `useDirection()`. Never branches on kind (rule 7).
- **The kind chip is the card's drag handle** when the list gives `marks.drag` (LIVE-1 AMENDMENT A): `draggable`, a grab
  cursor, the whole card as the drag image. Nothing else on a card turns draggable, so its text stays selectable (D-136).
- **`tone`**: `active` (absent) or `inactive` — a card that no longer acts, decided by its kind's View, never by the shell
  (UX-8 A6, D-980): `--text-primary` re-pointed to `--text-secondary` for its subtree and the kind's name in `--text-faint`.
  Tokens only — no opacity, no colour of its own (§4 «Inactive plan»).
- **`fold.shown`** (rule 12; UX-11 item 15, D-1064): `open` — the whole card; `folded` — the header and the kind's
  summary; `compact` — «فشرده», **one row**: the time, the kind and the kind's own one figure (`amount` — a #result's net,
  veiled as its header is; a #balance's amount), with the row's controls (actions on hover, «…», the chevron). Not drawn
  in a row: the meta, the tag chips, the ★ and what sits beside it, the summary, the broker stamp and the date note, the
  balance rail — `data-density="compact"` on the `<article>`, `data-card-header` on its header (the specs measure the
  row by it). One short `fold.mark` may stand in the kind's chip (an order that ended — §4 «سفارش پلن»). The chevron opens that card whole; closed again it is a row. A click on its surface still reads it.
- **`sign`** (UX-13 item 3, D-1165): a mark INSIDE the kind's chip, right after its name, in every density — so the actions
  never cover it (D-762). Decided by the kind's View, never the shell: today a #trade's live sign (§4 «A live trade's sign»).
- **`marks.moved`** (FEED-MOVE-1, D-1184): a mark right after the time, `--space-1` from it and inside the 4rem column, in every density —
  a card that stands where he put it (§4 «A moved card»). Built by the list; with none, the column is the time alone, as it was.
- **`ground`** (rule 12; UX-11 items 16 and 17, D-1065): `plain` (absent) · `breathing` · `profit` · `loss` — decided by
  the kind's View, never by the shell, named by `data-ground`. `breathing` is `card-breathe` (transparent ↔ `--bg-surface`,
  3.5 s, alternate) under `no-preference` only, `--bg-surface` held still under `reduce`; `profit` / `loss` are
  `--ground-profit` / `--ground-loss`. The pointer lays the hover ground over any of them, and stops the breath. Never
  the only channel: the View says the same in words (§4 «A card's outcome ground»).

### SelectMenu
Source: `client/design/SelectMenu.tsx` · Exports: `SelectMenu`, `NO_VALUE`
- Radix Select, for Symbol and Direction only (D-182); `NO_VALUE` is the explicit "none". Don't adopt it everywhere.

### StepperInput
Source: `client/design/StepperInput.tsx` · Exports: `StepperInput`
- A text number box + two step buttons (out of tab order); wheel steps only while focused; text, never a float.

### Tabs
Source: `client/design/Tabs.tsx` · Exports: `Tabs`, `tabIdsOf`
- **A row of tabs, one variant** (CHART-1, the plan's §2.4; D-1133): WAI-ARIA's tablist — `role="tablist"` named by `label`,
  each tab a `button` `role="tab"` with `aria-selected` and `aria-controls` its panel (`tabIdsOf` gives both ids; the
  panel, `role="tabpanel"` `aria-labelledby` its tab, is the caller's). Only the shown tab is in the Tab order; ← → move
  along the row as the page reads (turned by its direction), Home and End to its ends, and moving selects.
- 32 px on `--bg-surface`, a `--border` hairline under the row; the shown tab in `--text-primary` over a 2-px rule in it,
  the others `--text-secondary` — a rule as well as the ink (law 1). No portal: it works in «پنل پلن‌ها»'s window.
- Users: «پنل پلن‌ها»'s three tabs «پلن‌ها» · «سطوح» · «اندیکاتور» (CHART-1). Don't: a second tab component (the day
  bar's `DayTabs` is the day picker, not a tablist of panels); a tab that navigates.

### PointMenu
Source: `client/design/PointMenu.tsx` · Exports: `PointMenu`
- The header menu's list and items hung from where the pointer was (UX-12 item 7, D-1115): the installed Radix DropdownMenu, held
  open by its caller, its trigger of no size at the press — logical properties, so it mirrors by itself. A card's right click.
- Esc and a press outside close it; the caller says where the keyboard goes (`onReturn`).
- Don't: an entry that is not also in the card's «…» — a right click alone is not discoverable, and touch has none.

### HeaderMenu
Source: `client/design/HeaderMenu.tsx` · Exports: `HeaderMenu`, `HeaderMenuAction`, `HeaderMenuCheck`, `HeaderMenuFold`, `HeaderMenuLabel`, `HeaderMenuLink`, `HeaderMenuList`, `HeaderMenuNote`, `HeaderMenuSeparator`, `useHeaderMenuClose`
Source: `client/design/HeaderMenuSearch.tsx`, `client/design/menuSearch.ts` · Exports: `HeaderMenuSearch` — the search box inside a menu (UX-13 item 1, D-1152)
- A card's «…» (Radix DropdownMenu, portalled above the sticky bar): tag ticks, one link out, overflowed actions, and a command (`HeaderMenuAction`: «خواندن», READ-1).
- **A command whose answer is read in the menu** (`closes="when-answered"`, PAUSE-1, D-1124): the menu stays open while it is answered; the command closes it on success (`useHeaderMenuClose`), and a refusal stays inline in a `HeaderMenuNote` (D-818) — «تکثیر» refused while the day is paused. Every other command closes at once.
- **A pick closes or stays** — `HeaderMenuCheck`'s `after` (UX-13 item 1, D-1152): `close` (a tag: one a visit, the focus
  back on «…»), `stay` (the attach list's ticks, set in one visit).
- **A search inside a menu** (`HeaderMenuSearch`): a box at the top of what it filters, always there, the focus when the
  menu opens; a letter typed on any row lands in it (Radix's typeahead never sees it); ↓ goes to the first row shown below
  it; a plain Enter is its caller's — never an auto-repeated one; Esc, Tab and Ctrl+Enter pass on (`menuSearch.ts`). A row
  the pointer leaves — or that a narrowing search slides from under it — never takes the focus from the box (every row's
  `keepTheBoxFocused`, D-1160).
- **A list four rows high** (`HeaderMenuList rows={4}`): `--menu-row` (28 px, an item's least height) × 4, the rest
  scrolled inside; what stands after it in the menu stays in view.
- A list folded under one item (`HeaderMenuFold`, UX-10A item 1): one press opens or folds it, the menu stays open, `aria-expanded` says which, the chevron turned by the page's direction — «زیر کارتی قدیمی‌تر»'s cards, folded by default.
- **Inside a modal** (TAG-2, D-1085): the menu is drawn inside the `<dialog>` its trigger sits in (`portalTargetOf`), for a modal's page is inert — the lesson form's tags; anywhere else on `body`, as every card's. Esc closes the menu, never the modal under it (Radix takes it first, D-149).
- **His tags, one component** (TAG-2, D-1084): `TagPicker` (sections — one «برچسب‌ها», or one per account by its name — a search box always at the top, the tags four rows high with the ticked first, a pick that closes the menu (UX-13 item 1, D-1153), «مدیریت برچسب‌ها») and `TagChipList` (`of` `card` | `lesson`) live in `client/features/tags` behind its `index.ts`; a card's header and a lesson's row and form use them. Don't: a second tag picker or chip.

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

Source: `client/design/Toolbar.tsx` · Exports: `Toolbar`, `ToolbarBackContext`, `ToolbarEndContext` — the back slot + title +
actions + the app's end slot. `App.tsx` fills the back slot on every page but the journal (UX-10A item 5, D-1015):
«بازگشت» steps back if this tab moved inside the app (`client/app/back.ts`, in memory), else goes to the journal. **In a
window of 47.5rem and under the theme and the language leave the end slot** (UX-14 item 2, D-1182) — Settings → «ژورنال»
offers both at every width; the magnifier, «کار | شبیه‌ساز» and the reload stay. **A page whose own presses do not fit
beside them at 390 says `narrow="two-rows"`** (UX-14 item 3, D-1199): at that same width its presses take a row of their
own under the bar's, at the trailing edge, and the title gives way rather than the end group — «حساب‌ها» and «درس‌ها»;
`one-row`, the default, everywhere else. Don't: a new press in the bar without its
width measured at 390; a container query on the bar (its overflow would no longer widen the page, so no check would see it).

---

## 4. Patterns — shared shapes that live in features

Not shelf components: each is composed where it is used. The doc test checks each source exists.

### Accordion («وضعیت روز»)
Source: `client/features/day-status/DayStatus.tsx`, `client/features/backup/BackupPanel.tsx`
- Radix Collapsible; **the heading holds the trigger** (`<h2><Trigger>`), so the title is what is pressed and named, with
  `aria-expanded`. Chevron ▾ open, ◂/▸ folded by direction. Folded shows one summary line of facts in words, each
  isolated in `<bdi dir="auto">`. **Folded is hidden, never unmounted** when its content does work (D-809).
- Open state remembered per browser where it matters. Don't: a clickable `div`; colour as the summary.

### «مکث» and «پایان روز» — the day's two presses (PAUSE-1)
Source: `client/features/day-pause/PauseControls.tsx`, `client/features/day-pause/PauseMenu.tsx`, `client/features/day-end/DayEndButton.tsx`, `client/features/day-pause/birth.tsx`, `client/features/day-pause/DayPauses.tsx`
- **Where** (his screenshot, 2026-11-25): the strip's end row in «وضعیت روز», today only, with a measured clock, at its inline end —
  in reading order the written state while paused · pause ⇄ play (one `IconButton` `mark`, two faces) · the day's stop. The ★'s
  20-px boxes, `--space-1` apart, the words `--space-2` before them. **The row stays one line high** (D-638): the boxes overhang
  it by half their difference into the strip's row gaps, so no day's first card moves.
- **The state in words** (law 1): «مکث تا 14:30 بروکر» / «مکث», `--text-xs`, `--text-primary` at `--weight-medium` — brighter and
  heavier than the lines around it, **no hue** (red and gold stay money's); its tooltip since, until, and his own time. Folded,
  «وضعیت روز» names it as its first fact (law 2).
- **The pause press opens a small menu, not a dialog** — Radix DropdownMenu with the «…»'s list: «مکث معامله», what a pause
  never touches (`HeaderMenuNote`), «تا خودم ادامه دهم», 15 / 30 / 60 minutes each with its end, and «تا ساعت …» folded
  (`HeaderMenuFold`) over its time box — whose keys are its own (the menu's type-ahead would take a typed "1") but Esc and
  Tab; Enter in it presses «مکث». **A choice past the trading day's end is shut with its reason**, by the server's own rule,
  never clamped. A refusal is the menu's inline line (D-818), never a toast of English.
- **Play** resumes an open pause at once; **before a timed pause's end it asks once** — a `Dialog` `standard` whose first
  press, and focus, is «در مکث بمان». After either press the keyboard lands on the face that replaced the one pressed.
- **The stop** (`DayEndButton`, D-1123): the filled square, which always asks — a `Dialog` `standard` that says what ending does
  before why, one line each (the orders the journal removes, by the server's count; what is never touched; no more sends;
  «این کار امروز برگشت ندارد»; the pause ending with it, while paused), then the six reasons; «پایان روز» is the `danger` press,
  shut until a reason is chosen, and **Enter never confirms** (the first focus is the first chip). Final for the day: an ended
  day says why, with nothing to take it back (his Q1 = B).
- **Every door of a new plan, shut while paused** (D-1124; his ruling: "every way a plan is born is shut"): the bar's «پلن», each
  «ساخت #plan» (an #analysis, the prep, the routine, the AI's answers), a signal's and the next add's «پلن», the calculator's
  press — each `aria-disabled`, **kept in the Tab order**, the one sentence («روز تا 14:30 بروکر در مکث است — …») its tooltip on
  hover and on focus; no toast (law 2: the state is on the page). `N` then the digit opens nothing and puts the focus on the
  shut kind. The plan form's action row says the sentence and «متن شما نگه داشته می‌شود.», its «ذخیره» `aria-disabled`, the chord
  refused the same; «تکثیر» shut with the sentence. A 409 `PAUSED` the page did not see coming is said in the same places.
  The child card under a card (#note, #analysis) stays open: a pause stops new risk, not the journal.
- **The record shown** (D-1125): a #trade opened by hand inside one of his pauses wears one quiet line, «در مکث باز شد»
  (`--text-xs`, `--text-secondary`, beside its other one-line facts) — derived at read, so a later link to a plan takes it away;
  a fact, never a guard line or a mistake.
- Don't: a colour for the state; a pause carried past the day's end; a third press on the row; a confirm on Enter; a hidden
  door (a press that vanishes says nothing).

### SideColumn box
Source: `client/features/side-column/SideBox.tsx`, `client/features/side-column/SideColumn.tsx`
- `SideBox` (D-636): an `<aside>` with a heading and a fold button, or, folded, a rail button (icon + count) — each with
  `aria-expanded` and a label. Each box remembers its own fold. The column is drawn only when it fits (D-625).
- Users, in order: the mistakes box (SMB7-A, only when a trade carries a core tag) with the day's useful tips under it,
  then sessions, the guard's now (GUARD-BOX-1, D-1141 — today only, under «سشن‌ها», drawn once the guard has said what it
  is doing), wait list, position feed — **or, in its slot, «کارنامهٔ روز»** (DAY-STATS-1, D-1158: a past day, and today once
  ended and flat) — shadow signals («گفت‌وگو» left for its own button, D-850). The tips, the guard and the
  position feed are **today's only**: on any other day the column holds no box of them — no heading, no «فقط امروز», no
  empty box (UX-11 item 30, D-1069); the feed's slot holds the day's results there. **The shadow signals are on every day** (SIG-HIST-1, D-1075): a past day's box has
  its own title, **opens folded each time** and remembers no fold; a summary line on top, one line per signal whose time
  and side are its press (`aria-expanded`), the levels under it, hidden while folded. Don't: a box with its own chrome.
- **The start column** (its mirror before the day, `StartColumn`), top to bottom: the day's clock — on every day (CLOCK-1,
  D-1168) — then «آخرین خواندن از متاتریدر» directly under it, today only (GUARD-BOX-1 C5, its own condition), then the
  local ⇄ broker converter (AMENDMENT A, D-1169).

### The day page's three columns — hidden by his press (COL-HIDE-1)
Source: `client/features/side-column/columns.ts`, `client/features/side-column/columnsMemory.ts`, `client/features/side-column/useDayColumnsState.ts`, `client/features/side-column/ColumnControls.tsx`, `client/app/App.module.css`
- **Three columns, each hideable** (D-1205, D-1206): the clock column before the day, the day (its header and cards), the
  side column after it. **One control at each column's head** — the side box's fold in look (the chevron, `glyph`, no
  frame): the day's at the end of its month row, the clock's and the side's in their column's top padding, so no box
  moves. A button named «پنهان کردن این ستون», `aria-expanded="true"`, in the Tab order. **Never in the top bar** (no room
  at 390 — his settled answer).
- **A hidden column leaves a strip** (`--column-strip`, 32 px) at its place — the clock's against the rail, the day's where
  the day was, the side's at the window's edge — with the press that brings it back at its top: the side box's rail in
  look, named «نمایش ستون {name}», `aria-expanded="false"`. The focus moves to the strip when a column hides, back to its
  control when it returns.
- **What remains takes the whole width**: the day has no maximum while something is hidden, the clock keeps its
  `--feed-room` beside it; without the day, the clock and the side share the width. **The width rule still decides**,
  on the room his choice leaves: a column without its room is not drawn and leaves no strip (only a column he hid does).
  **At least one column stays**: the last he left shown keeps its control, `aria-disabled`.
- **Hidden is not silenced**: every reader of "is the column drawn" reads hidden as not drawn — the header's sessions
  row, «وضعیت روز»'s guard line as a press, the day's results line, «آخرین خواندن» in the guard's now — exactly as at a
  narrow width; toasts, desktop windows and sounds are outside the columns; Q1's banner stays at the window's foot. The
  side column's boxes keep their own folds: hidden is a third state beside open and folded.
- **The day hidden**: its column is its strip — the toolbar, the header and the cards, and on the simulator's page its
  transport bar, are not drawn; nothing is unmounted (a draft stays). `N` brings the day back and focuses the picker; the
  digits, `Ctrl+Enter` and a paste work through the card's dialog as ever.
- **Remembered per window** (`hamrah.dayColumns`, the simulator's `hamrah.sim.dayColumns`) in the browser's storage, behind
  try/catch — not the database, not a backup. All three shown when nothing is stored. **On a phone, and where what he left
  shown cannot be drawn, the page is today's and nothing is offered**: his choice is kept, not applied. Other pages: none of it.
- Don't: a fourth control in the top bar; a column drawn where its room is not; a strip for a column the width left out.

### The guard's now — a side box, and «وضعیت روز»'s one faint line (GUARD-BOX-1)
Source: `client/features/live-guard/GuardNow.tsx`, `client/features/live-guard/GuardBox.tsx`, `client/features/live-guard/GuardLine.tsx`, `client/features/live-guard/now/guardNow.ts`
- **One component, three hosts** (D-1141): `GuardNow` is the side box's body, the faint line's disclosure and its tooltip —
  one view model (`guardNowOf`, D-1140), so the now is never said two ways. Top to bottom: the stop (`--danger`, semibold), the
  pause in words (`--text-primary`, semibold — a pause is not a stop), R1's fact (`--danger`, regular), the guard's sentence
  (`--text-secondary`), the **four emphasised measures**, then the small lines (`--text-primary`, regular). **The stop is
  E-6's own** (`day_gate`, lent to the status — GUARD-READ-1, D-1147/D-1148): R1, R6, R29, «روز تمام شد», and R9's «سفارش‌ها
  برداشته می‌شوند — …» in the same ink, which alone does not put the risk and the rail at the edge (R9 is no stopped day);
  R1's fact is not said while R1 is the stop. `GuardNow` takes its host as a variant (`host`: box, disclosure, tooltip).
- **A measure is pairs** (§4 «The pair»): its name `--text-faint`; its figure `--text-sm`, semibold, tabular, isolated
  (`<bdi dir="ltr">`), in its state's ink with its mark before it; «از» and the limit `--text-faint`. Risk left, trades,
  the daily drawdown, the total — each only when he set it; set but not read, «?» in the warning state, never absent. The
  risk line's tooltip is §42's whole sentence. **The floating figure is a small line, never emphasised** (ruled).
- **Three states, no green** (D-031 / D-140 amended for this box only, by his word): calm `--text-primary` with no mark;
  near — at half its limit — `--caution` with ⚠; the edge — at ⅘, the moment R30/R31 speak at level 3 — `--danger` with the
  filled alert (its circle filled, its bar cut in `--bg-page`). Each mark is named by its state's word: never colour alone.
- **The box** (`SideBox`, `data-guard-box`): today only, under «سشن‌ها»; its fold remembered (`hamrah.guardBox`). Folded, the rail's
  figure is the risk left as a share of today's budget, «75%», in its state's ink with its mark; «?» in the warning ink when the
  risk used cannot be told; the drawing alone with no budget. No box while the guard is off.
- **The faint line** (`data-strip-row="guard"`, one of «وضعیت روز»'s two reserved rows, D-638 as amended): the risk left as the
  rail's share, the trades of their most, the guard in two words — `--text-faint`, a `--space-2` gap between pairs, **colour
  only at the edge — and on the guard's time while the last read is not known current**: past 20 s, after waking, or
  MetaTrader not answering, its time (or the word in its place) wears the last read's own `--caution` and ⚠ «به‌روز نیست»,
  read from the last read's one memory (`useReadMark`, D-1145), in the row's one line; blank on a past day. It never says what the end row under it says (the pause, «پایان روز»). Beside the
  box it is text; with no column it is a press (▸/◂, ▾ open) whose tooltip is the now and whose press opens it in place under
  the line, the cards moving by his press (`hamrah.guardNow`, folded on a fresh browser).
- **The balance hidden** (A6): no figure that is money — tenths of the day's start: the budget rounded down, the risk used
  up, what is left their difference (so they add up); the level the lock's stops must keep up; the rail a share.
- Don't: a fifth emphasised figure; green for "fine"; the now drawn twice in one host; a press to read again anywhere but
  the last read's own box or line (D-1148); a stop of the page's own reading;
  the pause or the stop moved off the end row.

### «کارنامهٔ روز» — a day's own results, in the position feed's slot (DAY-STATS-1)
Source: `client/features/day-results/DayResultsBox.tsx`, `client/features/day-results/DayResultsLine.tsx`, `client/features/day-results/ResultLines.tsx`, `client/features/day-results/ResultsRail.tsx`, `client/features/day-results/view.ts`, `client/features/day-results/place.ts`
- **Where** (D-1158, `dayResultsPlace` — one pure decision for both hosts): a past day, in the feed's slot (after the waiting
  list, before the signals); today only once ended by his stop AND MetaTrader holds no open position — "cannot tell" is never
  flat, so the feed stays; the broker's still-live day after his midnight shows neither; nothing of it on a live day of the
  simulator's page. Its fold remembered (`hamrah.dayResults`), open unless folded.
- **Seven lines of pairs** (§4 «The pair», a local pair class): trades (ideas — one pyramid is one idea — only when they
  differ; «باز» only when one is), W · L (a breakeven — a net of exactly 0 — only when there is one), the net in money and
  in R (each its own sign and ink; «R برای n از m» faint when not every closed trade has an R, «بدون R» with none), the mean
  R of a winner and of a loser (a side's «n از m» faint), the balance start → end in ONE left-to-right run with the
  currency once, and the change over the start toned by the P/L's own sign (none for a start ≤ 0); «طبق پلن n از m» with
  «تا حدی» and «بی‌پاسخ» faint (an unanswered trade is never «نه»); the best trade by R as a press to its card (the feed's —
  unfolded, through the filter, flashed once), with two or more closed. A day of no trade says so; a balance that moved by more
  than its trades says so in one faint line.
- **The balance hidden** (G8, failing closed — D-1142, D-1144): the net's R alone, «نسبت به شروع روز» and the %, no balance,
  no money anywhere, no moved line. It follows the balance itself and the header's eye; «آمار»'s own eye is «آمار»'s.
- **The rail**: the `chart` drawing and the day's net R in its ink — two decimals, «R» faint on its own line; from ±10 R one
  decimal rounded against him; the figure only when every closed trade has an R (the name then says how many do).
- **Colour**: `--profit` / `--loss` on the money, the R figures and the change, each with its sign (law 1); every other figure
  the ordinary ink. No ground, no motion: the box looks the same on a red day and a green day.
- **At a narrow width** (C3, D-1159; `client/features/day-results/DayResultsLine.tsx`): on a past day, while the column is
  not drawn, one line in «وضعیت روز»'s reserved guard row — «11 معامله 5 برد 6 باخت −1.42R», `--text-faint` `--text-xs`,
  every figure isolated and none toned, the R only when every closed trade has one; the row's own ellipsis. Plain text: no
  press, no tooltip. Blank with the column drawn, on a day with no #trade, and on today (the row is the guard's).
- Don't: a figure counted here (every one is C1's answer, «آمار»'s own functions); a running tally beside an open trade; a
  partial R sum shown as the day's; money on the rail.

### «نقشهٔ عملکرد» — six months of days, coloured by their results (HEATMAP-1)
Source: `client/features/journal/heatmap/HeatmapButton.tsx`, `client/features/journal/heatmap/HeatmapDialog.tsx`, `client/features/journal/heatmap/HeatGrid.tsx`, `client/features/journal/heatmap/HeatSummary.tsx`, `client/features/journal/heatmap/look.ts`, `client/features/journal/heatmap/range.ts`
- **The way in** (D-1233): the `dayGrid` icon after «امروز» in the month's row, above the calendar; shut, as the month's arrows are,
  while the simulator hides a random day's date. A `Dialog` as wide as its grid (`fitted`).
- **The grid**: a column a week, a row a weekday from Monday, six whole months; 18 px cells, `--space-hairline` between. It runs
  from the page's start edge, so in Farsi the newest week is on the left. A month's name stands over the week its first day
  is in. Narrower than the grid, the grid scrolls in its own box with the weekdays held; the dialog and the page do not.
- **A cell's colour** is the day's result over that day's start balance (his ruling), its side the money's own sign, its
  strength one of five — the same edges on both sides (his, 2026-12-25):

  | step | percent of the day's start | tokens |
  |---|---|---|
  | 1 | under 0.25 % | `--heat-profit-1` / `--heat-loss-1` (20 % of the colour) |
  | 2 | from 0.25 % | `--heat-profit-2` / `--heat-loss-2` (38 %) |
  | 3 | from 0.5 % | `--heat-profit-3` / `--heat-loss-3` (56 %) |
  | 4 | from 1 % | `--heat-profit-4` / `--heat-loss-4` (76 %) |
  | 5 | from 1.5 % | `--heat-profit-5` / `--heat-loss-5` (the colour itself) |

  A flat day is `--heat-flat`, filled; a day with no trade an empty outline; a day with no start balance to measure by a
  dashed outline, and its tooltip says why. No number in a cell.
- **Never by colour alone** (law 1): the tooltip and the accessible name say the date, the weekday, the trades, won and lost,
  and the signed percent; the scale under the grid stands between a − and a +.
- **Over the grid**: trades, won, lost, win rate, net, best and worst day of the window shown, best and worst by percent. The
  net is the closed trades' own, as «آمار» says it; a trade closed on a later day is in the net of its own day and in the
  colour of the day it closed (D-1232). The header's eye hides the net alone: the percents and the colours stay (his word).
- **Keys**: an arrow comes to the grid at the page's day, then moves as the cells lie on screen; Enter or a press goes to the
  day; one `Esc` closes, a cell's open tooltip or not. One cell in the Tab order.
- Don't: a figure counted in the page; a number or a mark inside a cell; the colour from the rounded percent's sign.

### The day's clock — the top of the start column (CLOCK-1)
Source: `client/features/day-clock/DayClockColumn.tsx`, `client/features/day-clock/DayClock.tsx`, `client/features/day-clock/AnalogueFace.tsx`, `client/features/day-clock/LedFace.tsx`, `client/features/day-clock/faceChoice.ts`, `client/features/day-clock/reading.ts`, `client/features/day-clock/captions.ts`, `client/app/clock/useSecondNow.ts`
- **Where** (D-1168; ruled 2026-11-25 14:37): the first thing in the start column, on every day; «آخرین خواندن از متاتریدر»
  directly under it (today only). Where the start column is not drawn — 1280 with the rail, any narrower window — there is no
  clock: the journal's times already say broker time.
- **What it shows** (`readingOf`, D-1167): the broker's wall clock, from the offset the journal measured for the account's own
  login (the clock-notice read's `clock`, `clockBasis` — never a second offset, never one written in core, C14); his own clock
  under it by his switch «نمایش ساعت محلی» (§87's line, his time to the second). **A stored offset not of today's broker day
  is said** — «· اندازه‌گیری {day}» in the caption; the face never shows a stale offset as now. No login, an unmeasured login,
  a failed read: his own clock, labelled «ساعت تهران». On the simulator's page: the played instant to the minute, its gold
  `--practice` (`[data-played]`).
- **The analogue face** (his Q1 = A1 — the emblem and the default): 160 px; a disc, `--bg-surface` with its `--border`
  hairline; the 12 batons only — `--clock-gold` at 12 / 3 / 6 / 9, `--text-primary` elsewhere — no minute ticks, no
  numerals; the HOLLOW hour hand (`--mark-stroke`, 1.5 px) and the gold minute hand (`--clock-gold`) — the mark's two bars; a
  `--text-faint` hairline second hand; a hub. Never mirrored (law 5): clockwise is not a direction of text.
- **The LED face** (his Q2 = L3, D-1170): DSEG7 Classic — a font file (keshikan, SIL OFL 1.1, its licence
  `fonts/DSEG-LICENSE.txt` beside it), fetched only when this face is drawn, `font-display: block`. A panel of the dial's
  ground and rim (`--bg-surface`, `--border`, `--radius`): HH:MM at 40 px in `--clock-gold`, the seconds a 20-px pair in
  `--text-secondary`, each over the font's «8»s in `--bg-hover` — the unlit segments, so lit and unlit differ by shape. Left
  to right in either language (law 5); `aria-hidden`. No seconds on a played clock, nor under reduced motion.
- **The press** (ruled 2026-11-23 15:40): the face is one `<button type="button">` — a press switches analogue ⇄ LED,
  remembered by this browser (`hamrah.clockFace`, D-145's kind: no row, in no backup); analogue the default, and whatever
  else is stored. The caption lines stay outside the button. The app's own focus ring; no ground, no border of its own.
- **Words**: the caption under the face (`--text-xs`, `--text-secondary`) — «ساعت {broker}», the account's own broker word;
  the local line (`--text-xs`, `--text-faint`, tabular). The face's button is named by the caption, HH:MM and what a press
  does («برای ساعت دیجیتال بزنید.»); its drawing `aria-hidden`; never a live region. Its tooltip: the offset and the broker
  day it was measured on.
- **Asked again while stale**: while the offset is not today's, the same journal-only GET once a minute and on returning to
  the tab — never MetaTrader; it stops once the answer is today's.
- **The converter under the last read** (AMENDMENT A, D-1169; ruled 2026-11-30 14:25): two small fields side by side,
  «محلی» and «بروکر» faint over each, HH:MM, digits only (his Persian digits read as Latin), `dir="ltr"` in either language;
  typing in either fills the other at once — no button; empty by default, the present minute as each placeholder; Esc in a
  field or × (in its own cell, so the fields never move) clears both. «روز بعد» / «روز قبل» under the converted time
  (`--text-secondary`), words not colour. It reads the face's own reading — the same offset, the same stale mark under it;
  no offset known: one faint line says so and nothing is converted. No title, no box of its own.
- Don't: a second offset, timer or read; a sweep or a transition; a clock package; the clock where the column is not drawn;
  a converter with an offset of its own, or one that guesses; the LED font fetched for the analogue face, or a fallback's
  digits in its place; a setting for the face anywhere but the press.

### «آخرین خواندن از متاتریدر» — the start column before the day (GUARD-BOX-1 C5)
Source: `client/features/mt-read/MtReadBox.tsx`, `client/features/mt-read/MtReadLine.tsx`, `client/features/mt-read/ReadParts.tsx`, `client/features/mt-read/FaintRead.tsx`, `client/features/mt-read/MtReadScope.tsx`, `client/features/mt-read/useReadAgain.ts`, `client/features/side-column/StartColumn.tsx`
- **The start column** (D-1143): the side column's mirror, fixed on the day's inline-start side between the rail and the day,
  drawn only while that side leaves `--feed-room` (`useStartColumnFits`), at the side column's layer, its empty width passing
  clicks through. Drawn on every day since CLOCK-1 (D-1168): **the day's clock at its top** (below), then this box directly
  under it — the box today only, its own condition unwidened.
- **The box** (`data-mt-read="box"`, not foldable, no `SideBox` fold): the title `--text-faint` `--text-xs` over a hairline; the
  time of the guard's last answered read (his clock, to the second) **prominent** — `--text-base`, semibold, tabular, isolated,
  `--text-primary`; its age «3 ثانیه پیش» `--text-faint` beside it, stepping once a second (and at the bound); under it the last change
  («آخرین تغییر 14:22 · #03 پر شد», `--text-xs`, `--text-secondary`), a press to its card as the feed's lines, what it covers
  as its tooltip; «امروز تغییری نبوده» when nothing changed — and no change line at all until a card of his on the day is
  in hand (an empty read cannot be told to be his).
- **Stale** — past 20 s, or not seen since the page woke: the time and the age in `--caution` with ⚠ named «به‌روز نیست»;
  **never the fresh ink on a read not known current**. **Silent** (MetaTrader or its connector not answering): «متاتریدر جواب
  نمی‌دهد», `--caution`, semibold, «آخرین پاسخ …» faint after it when this visit saw one. Starting, another account, not bound:
  the guard's two words (§160). The guard off: nothing drawn. No money.
- **Where the start column is not drawn** the same read is one line (`data-mt-read="line"`) at the end of the guard's now — the
  side box, the faint line's disclosure, its tooltip — pairs that wrap only between pairs; its last change text, not a press;
  nothing while the guard is not reading his account (the now's sentence says it).
- **«خواندن دوباره»** (GUARD-READ-1, Q1 = A ruled; D-1148): a quiet press — ↻ (`reload`, 12 px) and his word, `--text-xs`,
  `--text-secondary`, underlined on hover and focus, its tooltip what it reads — under the time in the box, after it in the
  line; in the faint line's tooltip its words alone (no press can be reached there). Beside it, in one pair: «در حال خواندن…»,
  «خوانده شد 15:26:07» (the read's own moment, his clock), or «هنوز خوانده نشد» in `--caution` — past 20 s on the one timer,
  still listening, or refused. Drawn only while there is a read of his to read again; **never disabled**.
- Don't: a disabled press; a second timer (the press's 20 s are the read's own timer's); a cause guessed for «هنوز خوانده
  نشد»; the danger ink for a stale read; the line and the box on one screen.

### Chat panel («گفت‌وگو»)
Source: `client/features/ai-chat/ChatLauncher.tsx`, `client/features/ai-chat/ChatPanel.tsx`
- A floating button on today's tab, bottom-start beside the sidebar's (its name and tooltip «باز کردن گفت‌وگو»), above
  the toasts; it reads nothing until pressed. The panel is a `Dialog` `chat`: the meter and «کارت صبح» / «پیش‌نویس مرور»
  at its head, the thread filling it and following a streaming answer, the gate **one calm line above the composer**,
  which stays editable — only sending waits. Esc / × close it (the question is a draft already); open or closed is
  remembered per browser (`hamrah.aiPanel`, closed by default). «ساخت #plan» closes it before the plan form opens (P4).
- Don't: a greyed composer for a closed gate; a panel over the plan form.

### Nested cards (one card drawn under an older one)
Source: `client/features/attach/AttachLayer.tsx`, `client/features/attach/AttachControls.tsx`, `client/features/attach/UnderMenu.tsx`, `client/features/cards/CardList.tsx`
- LIVE-1 AMENDMENT A (D-912): a card dragged by its kind chip onto an **older** card is drawn under it — above it in the
  day as it happened, below it newest first (UX-10A item 2, D-1015): the rule is time, never the place; a drop on a
  newer card is not prevented, so the browser says no. The row: indented a `--space-6` step per level (two at most), an elbow in the
  gutter from the card above with its arrowhead at the parent's end (`--text-faint`), and a step smaller (`[data-nest]`).
  Logical properties only, so it mirrors by itself. A row that would take the drop shows a dashed `--border-control`.
- The order is `threadCards`' — a parent, then its children in their own time — the same in the feed, the read screen's
  walk and `day.md`. A #live is placed by its trade and never dragged.
- **Newest first by default** (UX-10A item 2, D-1015): `orderThreads` turns the **threads**, never the cards in them — a
  parent stays first, its children under it in their own time. The icon beside «فیلتر» turns it («جدیدترین بالا» /
  «قدیمی‌ترین بالا»), remembered per browser (`hamrah.dayOrder`); the read screen's walk follows it. Display only:
  `day.md`, the AI package, the review and the server's order stay the day as it happened.
- Keyboard: the card's «…» holds «زیر کارتی قدیمی‌تر» (`HeaderMenuFold`), **folded until pressed** (UX-10A item 1): open,
  it lists the older cards it may go under, ticked where it is — **newest first, each row its time, kind and reference**
  (`11:55 · Plan · P-NKA0D`, UX-11 item 4, D-1041), never its words. **Detach** is an `IconButton`
  (`detach`) on a card he drew under another; at once, with the deletion strip's look and fifteen seconds to undo (P5).
- **A card made under this one** (UX-12 item 7, D-1115): a right click on a card's ground or header opens `PointMenu` with the kinds the
  registry offers (`madeUnder`) — «تحلیل زیر این کارت», «یادداشت زیر این کارت» — and the same two stand in its «…», above «زیر کارتی
  قدیمی‌تر». The kind's ordinary form; its save is one request, drawn under the card or not written at all. **The browser's own menu
  stays** with Shift held, while text is selected, and on his words, a picture, a link, a button, a field or a dialog
  (`journalMenuOn`). The time opens at the later of the clock and the parent's own moment, to its second.
- Every press says what it did: an attach a toast, a detach the strip, a refusal its reason in words.
- Don't: an attach onto a newer card; «بالا» in its words (the order turns; «قدیمی‌تر» / «مادر» do not); a second drag handle on the card.

### A moved card (another place in its day's list)
Source: `client/features/feed-move/gap.ts`, `client/features/feed-move/InsertionLine.tsx`, `client/features/feed-move/MovedMark.tsx`, `client/features/feed-move/MoveMenuItems.tsx`, `client/features/feed-move/useKeepInView.ts`, `client/features/attach/AttachLayer.tsx`, `client/features/attach/UndoStrip.tsx`
- FEED-MOVE-1 (D-1184): his own #analysis, #plan or #note, dragged by its kind chip — the attach's one drag — onto the **gap between
  two cards**, stands there with the cards drawn under it. Its time stays the one he wrote. Any day of his; never across days.
- **Two targets, one sign.** The 8 px at a row's top and bottom edge (`EDGE_PX`, the row's own padding) are the gap beside it; the rest of the row is the
  card, and the attach (§4 «Nested cards»). Over the gap: the **insertion line** — solid, `--space-hairline`, `--text-primary`, the list's whole width, an
  8-px dot at its inline start — on the hairline between the two rows, or just inside the list's first and last row. Over a card: the attach's dashed
  box. Never both. The line is out of the flow and `aria-hidden`: no card moves under the pointer.
- **No gap**: inside a thread; on either side of the card itself; for a kind that stands at its own time, a nested card, or one a trade or a result hangs
  under; while a filter is on (two rows may hide others between them). There the edge belongs to the card, as before.
- **The mark** (his Q2 = A): the pack's `moved`, `feed` size, `--text-faint`, beside the time in every density; its words are its tooltip and its name; no Tab
  stop. No colour of its own. Dropped back where its time would put it, the card wears none.
- **Undo**: the deletion strip's look and fifteen seconds, the detach's own strip (`UndoStrip`): «جابه‌جا شد · N ثانیه», «بازگردانی», ×. The newer of a
  detach and a move replaces the other. Done, a toast; refused, its reason in a toast, and the day is read again.
- **Keyboard** (D-1185): the card's «…», after «زیر کارتی قدیمی‌تر» — «یک ردیف بالاتر», «یک ردیف پایین‌تر»: one thread past per press, as drawn; shut at the list's
  ends. A card that may not move now says why in their place, in one note; a kind that never moves says nothing. The focus stays on that card's «…», so
  Enter opens it for the next row, and the card is brought to the middle of the window if the move took it out of sight.
- The read screen walks the same order; `day.md`, the AI package and every figure stay by the time.
- Don't: a gap that opens under the pointer; a colour of money on the line or the mark; a sign for a place the drop would not go.

### A tacked card («سنجاق», the day's top)
Source: `client/features/day-tack/TackToggle.tsx`, `client/features/day-tack/DayTacks.tsx`, `client/features/cards/CardList.tsx`
- **The press** (DAY-PIN-1, D-1118): the `tack` mark right after ★ on every card's header — the ★'s own box, `aria-pressed`, on a
  fill behind the glyph as every mark; named by what it does («سنجاق به بالای روز», «برداشتن سنجاق»). Not drawn in «فشرده», as ★
  is not. Shown the moment it is pressed; at most two a day, and **a third is refused naming the two** as the attach list names a
  card («10:42 · پلن · P-NKA0D»), in an error toast.
- **The day's top**: up to two rows over the list, in the list's own box, in tack order — whatever the day's order, density or
  filter; nothing at all on a day with none. A row is **a reference, never a card**: the tack (let it go), the time in
  `--text-faint`, the kind in its accent, and its kind's folded line, the words alone (`Summary`, `layout="line"`:
  its position, else its first words), clipped — no prices, no tags, no actions. The whole rest of the row is one press to the card where it stands: unfolded, in view, flashed, a
  filter hiding it cleared. A child's row stands alone and its press lands on it under its parent.
- Not sticky (his ruling): it costs no height in the trading moment.
- A card back from the bin whose place was taken comes back without its tack and says so, in a toast, on both ways back.
- Don't: a second `<li data-card-id>` of a card; the word "pin" (that is §4 «پنل پلن‌ها»'s window); a tack on the simulator player's cards.

### Read screen (one card, full-screen, to read)
Source: `client/features/read-screen/ReadLayer.tsx`, `client/features/read-screen/ReadScreen.tsx`, `client/features/read-screen/ReadPage.tsx`, `client/features/read-screen/ReadShot.tsx`, `client/features/read-screen/FormatBar.tsx`, `client/features/text-marks/MarkedText.tsx`
- READ-1 (D-914): a click on a card's surface opens it to READ — `Dialog` `reader`; the pencil still edits, and the
  prose stays selectable (D-136). «خواندن» in the card's «…» (`HeaderMenuAction`) is the keyboard's way in.
- One quiet meta line as the title: `kind · HH:MM · symbol · ★ · tags` (the kind by its name), and «N کارت متصل» when cards are drawn
  under it — they are never drawn inline. The text at `--text-lg` in a 48rem column, a #live's event lines without
  thumbnails, then the screenshots in the same column.
- **A picture has three sizes** (UX-12 item 4, D-1112; his ruling of 2026-11-23 14:34). **Default**: its own pixels at most, never wider
  than the text. **A press makes it smaller still** (`--read-shot-small`, 540 px — the smallest an ordinary card capture still
  reads at) and a second gives it back — offered only where the picture is drawn wider than that, measured (`offersSmaller`); the
  press's name says what it does, the choice is never stored. **One quiet icon at its top-end corner** (`expand`, the mark
  size in `--text-faint` on `--scrim`) fills the page **inside the same dialog** (P4): there ←/→ walk this card's pictures by the
  page's direction and stop at the ends — never the day — and a press or Esc gives the page back, the focus on that icon.
  Each picture wears its number, «عکس N», at its top-start corner. They load with the page.
- **«عکس N» in the text is a link to picture N** (UX-12 item 5, D-1113): a press on exactly his own characters (`PictureLinksContext`,
  given by the page that draws the pictures — the read screen alone), in the ink around them, underlined, named «رفتن به عکس N»; the
  picture's top comes to the page's top and wears the focus ring's line for 1.6 s, the keyboard staying on the link. The word is the
  language packs' (`pictureWord`, every pack's matched), Latin digits, a number the card has. Don't: a link in the feed, where a row's
  pictures may not be drawn; a link that adds or drops a character — the marks are counted in what is drawn.
- ←/→ by the page's direction (the viewer's convention) and a swipe (`swipeStepOf`) walk the day in the list's own order
  (`orderThreads` over `threadCards`, UX-10A item 2 — the next card is the one below it on screen): a card, then its children, each on its own page, which starts at its top. Esc and × close it to the same place
  on the page — the card he opened at the same height — and the keyboard to the «…» it came from.
- **The formatting bar**, docked at the foot, ONE row (a second only on a narrow window): size (کوچک · عادی · بزرگ),
  three tones + بی‌رنگ, پررنگ (`aria-pressed`). It acts on the words selected in the text and says so while none are;
  a press keeps the selection. Saved at once; a failure puts the marks back with a toast. Ctrl+A selects the text
  alone, so the bar works from the keyboard. A mark's size is a step either side of its text's own on the type scale.
- Don't: any other formatting (lists, links, headings, fonts, alignment) — a #note written in the editor is the one
  exception, drawn here as he set it (§4 «Note editor»); the bar in any other kind's form; a modal over it.

### Note editor (a #note, written)
Source: `client/features/note-editor/NoteEditor.tsx`, `client/features/cards/kinds/note/Form.tsx`, `client/features/text-blocks/BlockText.tsx`, `client/features/settings/note-autosave/NoteAutosaveSection.tsx`
- NOTE-1A (D-964 … D-967): opening a #note to write — new or existing, the pencil, `N` then its digit — opens the editor
  in the card dialog, which is `Dialog` `chat` (≤ 44rem × 80% of the window) and, with «تمام‌صفحه», `reader` (the whole
  window): two sizes the shelf already has, no new one. The card form's own fields stay around it — time and date,
  author, reminder, the screenshots' strip — so nothing a note had is lost.
- His page in a 48rem column, the read screen's text size and the feed's paragraph shapes: what he writes is what he
  reads (`BlockText`). The paragraph row (heading, subheading, list, numbered list, quote, code · right to left, left to
  right · «تمام‌صفحه») and **READ-1's own bar** (size, colour, bold) are docked at the foot, with the autosave's
  one line under them (saved at HH:MM:SS · failed, will retry · stopped, changed elsewhere). Each button is `aria-pressed`
  for the paragraphs or words selected, and a press never takes the selection.
- **The text keeps six lines at least** (UX-9 item 3, D-1014; FORM-FIX-1, D-1108): the form fills the dialog
  (`data-layout="editor"`), the page is the text's own scroller (`data-editor-page`) and **never goes under six lines of the
  form's type — 161 px with its padding and edge**, whatever else the form holds; the bars, the fields under them, Save and
  Cancel keep their height, all of it in the flow, so no part is ever drawn over another. **What yields, in order:** the
  pictures — one row of thumbnails 7.5rem × at most 4.5rem, each shown whole, scrolled sideways — then the dialog, which
  scrolls with × at its top and the action row stuck to its foot (§3 `ActionRow`). The fields sit two by two (author · time,
  reminder · time, the screenshots across), and the chat holding the editor rests at the window less a margin, up to
  48rem. Any other kind's form is as tall as its parts: its dialog has always scrolled, its text box growing (§3 `Field`).
- **The text grows to 80 % of the window, then scrolls; the bars and Save stay in view** (UX-13 item 4, D-1163; his ruling
  on item 11 — it replaces "only the text scrolls"): the page grows with what he writes from its rest height up to `80dvh`,
  and only past that scrolls inside; the chat grows with it up to the window less its margin. Where the window cannot hold
  the page and the rest, the dialog scrolls, the action row stuck to its foot and **the two bars stuck just above it**, over
  the page's last lines — never over the fields under the editor; ProseMirror brings his caret into view above them. The
  handle on the page's foot edge sets it by hand within the same limits. Measured before it (FORM-FIX-1's layout, seven
  pictures): the text had 161 px of a 720-px window in the dialog (22 %), 574 of his 1089 in full screen (53 %).
- **In a small window the text is the main box** (UX-13 item 11-1, his Q2 = B; D-1172): under 900 px wide or 800 px high
  (`cards/smallWindow.ts`, the one constant — 1280 × 720 is one), a #note's and an #analysis' day and time fold to ONE line
  of pairs — Day, «زمان وقوع» whenever the card has an instant, Time — with a ghost `sm` «تغییر روز و ساعت» that opens the
  boxes in place, Day's focus; a refused time opens them by itself, and opened they stay open for the form's life. The
  #note's order of yielding: author and reminder share one row (one column under 40rem), the day line under them, the
  pictures one row of 64-px thumbnails cropped to fill (`object-fit: cover`), and the text takes the rest — 40 % of the
  window at least at rest, growing from there as above. A #plan's prices stay on top and a #trade's form keeps its order:
  the kind's own form says `text-first` around its frame (a context), never a registry field and never the frame.
  An #analysis' text box (a form, not the editor) rests at half the window's height there — five lines where that is more —
  and grows from there to 80 % (D-1173).
- Keyboard: Ctrl+S saves and stays; Ctrl+Enter saves and closes; Ctrl+B bold; Ctrl+Z / Ctrl+Y the editor's own undo; Esc
  and × close — asking «تغییرات ذخیره نشده — بسته شود؟» only while words are unwritten (an autosave writes them), and
  sealing what autosave wrote into the card's history first. Enter keeps a list, a quote or a code run going; on an
  empty list line it ends the list; Backspace at a block's start takes the block off.
- Ctrl+V of a screenshot goes to the strip, as in every card form (P4: never a modal over the editor).
- Don't: links, fonts, alignment, tables, nested lists, an image inside the text; the editor for another kind; a second
  bar of marks of its own (READ-1's is the one); a history row per autosave.

### Lesson library («درس‌ها»)
Source: `client/features/lessons/LessonsPage.tsx`, `client/features/lessons/LessonRow.tsx`, `client/features/lessons/LessonForm.tsx`, `client/features/lessons/LessonFormHost.tsx`, `client/features/lessons/ImportDialog.tsx`, `client/features/lessons/LessonTagMenu.tsx`
- MENTOR-1A (D-918): a page of the rail, `#/lessons`, the journal's one library. Filters on one block above the list:
  the mentors as a `ChipGroup` («name · N», counted in the status shown, before the words), a search box (the fold of
  `shared/search/fold.ts` — «ی»/«ي», «ک»/«ك», «ا»/«آ», ZWNJ, harakat and Persian digits never decide, D-1174), a native `Select` of the triggers («همهٔ
  محرک‌ها», «بدون محرک», the registry's eleven) and the statuses as a `ChipGroup`; «N از M» beside them.
- A row: his words first at `--text-base`, then one quiet line — the status word when not active, «mentor · kind» in
  a hairline chip, strength or weakness in words, «★ سنجاق‌شده», the triggers as hairline chips, the source (a link
  only when it is a web address), «از کارت» / «از مرور روز …». Every state a word (law 1); no colour of its own.
- A DRAFT takes «فعال کردن» and «بایگانی», one press each (S2: "reject a draft in one press"); every row its edit
  `IconButton`. **No delete** until MENTOR-1C's «discard» brings it with P5's undo.
- **His tags** (TAG-2, D-1084) — **any account's** (his ruling: an account switch changes nothing here): on a row, the
  cards' chips after the triggers and the cards' «…» («برچسب‌های این درس») before the edit, a tick written at once
  (not a lesson edit); in the form, a «برچسب‌ها» field of the same chips and «…», held in the draft and saved with
  the lesson. The menu's headings are the accounts' names only when more than one offers a tag. A native `Select`
  beside the triggers' — «همهٔ برچسب‌ها», «بدون برچسب», each tag some lesson carries (an `<optgroup>` per account when
  more than one) — shown once a lesson carries a tag.
- **One form for the app** (`LessonFormHost`, above every page): the page's «درس جدید» (and bare `N` on the page), the
  edit, a card's «…» «تبدیل به درس» and a review answer's. A `Dialog` with the dirty question and Ctrl+Enter; the text
  one line with the day review's counter («N مانده»); triggers a `fieldset` of checkboxes (the card filter's — a
  `ChipGroup` is single choice); polarity a `ChipGroup` with **no default** — the save stays off until he says.
- «وارد کردن…»: the bundled suggested lessons in one press, or picked markdown files; what the press left — the count,
  the lines left out, or the lines to fix when nothing was imported — is inline (D-818), the press itself a toast.
- Don't: a lesson made ACTIVE by anything but his press; a trigger named anywhere but the registry's table.

### Tip (the mentor's voice)
Source: `client/features/tips/TipCard.tsx`, `client/features/tips/TipsProvider.tsx`, `client/features/tips/LikedTips.tsx`, `client/features/tips/ReviewTips.tsx`, `server/tips/tip-window.ps1`
- MENTOR-1B: a lesson of «درس‌ها» shown by `selectTip`'s fixed rules — **never a rule alert, never trade advice, never
  over a card**. In the page it is inline, in a slot: `full` at the day's top (PRE_SESSION), `compact` — one quiet row —
  for the day's other moments at the top and under the #result a loss or a planned win was, and in a reviewed green day.
  Ground `--bg-raised`, a hairline, and a 4-px inline-start rule in `--border-strong` as its only mark; his words at
  `--text-base`, `dir="auto"`; a hairline «mentor · kind» chip; «چرا الان: …» on the full one; his two answers as
  `IconButton`s `like` / `dislike` (labels «به‌دردبخور بود» · «الان نه»). Answered, it folds to one line «✓ ثبت شد»;
  a failed answer is an error toast and the buttons stay. No colour of its own; no motion of its own.
- **The rotation's window** (SMB7 item 2, his rulings R1, R4): the mentor's calm voice at random times, in a small
  window in the **screen's** lower inline-end corner (left in Farsi), drawn by the server with the app's own tokens
  (`--bg-raised`, `--border-strong`, `--text-primary`, `--text-secondary`, `--bg-raised-hover`), each text in its own
  direction; it never takes the focus, fades and rises in over `--motion` and out the same (none when Windows' animations
  are off), stays the set seconds (default 30) and pauses while pointed at; «به‌دردبخور بود» · «الان نه» · ×. Never
  while a dialog of the journal is open, nor a minute after; never in the simulator or a test journal.
- **The same window says a refused cancel** (EXEC-CANCEL-1, D-1090 — the journal's one desktop door): the page toast's own
  sentence, a ✖ before it in `--danger`, the broker moment «10:56 بروکر» in the mentor's place, no answer row, **no
  countdown — it stays until ×**; once per refusal, with the page closed too; no switch of its own. Never Telegram, never the
  Windows toast.
- **And an order that turned up after it was recorded as not placed** (EXEC-SENT-1, D-1104; `FARSI_COPY_REVIEW.md` §152,
  APPROVED): a refused cancel's window exactly — ✖, the broker's minute, until ×, once, no switch — with a second line when
  the plan holds another live order. Only while the order is in MetaTrader: waiting, or filled.
- **And a plan's fill** (DESK-NOTIFY-1 part B, D-1098): the journal's own chime, once, as the window appears, and one line
  per fill — «14:22 · پر شد · XAUUSD فروش 0.08 · P-HGXW1» (his minute, the plan's order and its id; never a price, never
  money) — the deal's broker minute «12:52 بروکر» in the mentor's place, no mark, no answer row, **staying until ×** (his
  ruling, 2026-11-24 06:55); two fills of one tick are one window, two lines, one chime. Its switch is Settings → the
  account → «اعلان‌ها» (on by default); it sounds on a stopped day and with a position open; a trade with no plan makes no
  sound. No stacking rule yet: a day of fills can lie in the corner, the latest on top (NOTIF-1's).
- **And a new shadow signal** (DESK-NOTIFY-1 part A, D-1136): «10:44 · XAUUSD خرید · سایه», the marks «E1 · SL · TP» on a line
  of their own, the signal bar's broker minute «کندل 10:42 بروکر» in the mentor's place; no mark, no sound, no answer row; the
  tip's own seconds, paused under the pointer (a signal is an invitation that expires); its one press «باز کردن ژورنال» opens
  the signal's day. Only by the signals box's speaker (off by default); never on a stopped or paused day, never after its
  8 minutes; held while the journal cannot tell whether the day is stopped, and in the tips' calm hold.
- **And an order of his plans that ended without a fill** (ORDER-END-1 part 2, D-1138): «13:10 · برداشته شد: Bid به 3564.50 رسید ·
  XAUUSD خرید · P-CSSP2» — his minute, why (the card's own words), the order, the plan's id — a line each when several end
  together; the end's broker minute in the mentor's place; no mark, no press; **its own soft sound** (E5 → C5, quieter than the
  fill's chime); the tips' seconds (30), paused under the pointer. Never his own cancel, a hand removal or a catch-up. The day's
  page says the same line once in an `info` toast. Its switch: Settings → the account → «اعلان‌ها», on by default.
- **The day's useful tips** (SMB7 item 3): a `SideBox` beside the day's cards, today only — his liked tips, quiet —
  directly under the mistakes box (SMB7-A, R4).
- Don't: a tip in the sticky foot (it would lie over the cards — S5); a tip that pulses, counts down or colours itself;
  a tip from a model at display time; a tip as a toast of the event channel.

### Refetch after a write (the write bus)
Source: `client/app/dayChanged.ts`, `client/features/live-guard/recorded.ts`
- **Every write re-reads what the day view shows; no reload, ever** (D-845). The API function that sends the write
  announces it once answered (`announced(…)`); a read the day view makes takes `{ refetch: 'on-day-change' }`.
  What the server changes by itself is announced by the guard's poll when `guardChangeOf` moves.
- `client/app/day-changed.test.ts` reads every client write; a quiet one is named with its reason.
- Don't: a re-read left to the caller; a timer to catch a write; a cache or keyed invalidation (D-036).

### Secret value
Source: `client/features/settings/secret/SecretValue.tsx`
- A secret that is set shows **masked** (`••••••••` + its last four, LTR), with an eye (read on the press from its
  one route, shown; pressed again, dropped) and a copy (read if not shown, written, «کپی شد», kept nothing) — and
  «توکن جدید», which opens the box for a replacement, saved once as before (D-846). The page holds it only while shown.
- The executor token and the Telegram bot token. Don't: the Claude key (last four only, D-795); a secret in a list or
  status answer; a reveal without its header.

### Settings category page
Source: `client/features/settings/SettingsCategories.tsx`, `client/features/settings/CategoryForm.tsx`, `client/features/settings/registry.ts`
- **Layout**: a nav column at the inline-start (right in Farsi) and the pane beside it; where the column is too narrow
  for both (a container query, D-625's rule), the nav stacks above and its items wrap. Each category: a drawn icon
  (`aria-hidden`) + its name; the current one `aria-current="page"` with a ground step and the heavier weight — not
  colour alone. `#/settings/<category>?account=<id>`.
- **Registry**: every setting is in exactly one block of one category (`registry.ts`); `registry.test.ts` reads the
  schemas that store them, so an orphan or a duplicate is red. A block saves through the category (`category`), on its
  own (`secret` — a token or a key, never in another write), by its rows (`rows`), or as pressed (`instant` — the theme,
  the language, and «حساب»'s «اعلان‌ها»: a speaker per voice, the row named; DESK-NOTIFY-1, D-1097) — or holds
  nothing to save (`none`): «افزونه‌ها» (MOD-1, D-1058), the eighth category, before «شبیه‌ساز» (which stays last), its
  icon the pack's `listLines`. Its one block is a compact table from the module registry, one row per area — Part ·
  Contacts · Needs · Version seen — every cell in words (never blank, never a guessed version), hosts and versions left
  to right; read on open only (`client/features/modules/rows.ts` decides).
- **Search**: a box at the top of the nav (`dir="auto"`) matching block titles and field labels (either yeh and kaf,
  ZWNJ ignored); non-matching categories go `--text-faint`, the matching block in the pane gets a hairline at 3:1;
  «تنظیمی با این نام نیست» when nothing matches; Enter opens the first match.
- **Save**: **one «ذخیره» per category** (sticky at the pane's foot), disabled until something is dirty and nothing
  dirty is invalid; Enter in a box or Ctrl+Enter presses it. Dirty blocks are written in the pane's order through
  their own routes, stopping at the first that fails; one toast says the outcome. A category of secrets only
  («اتصال‌ها») has no category save.
- **Dirty guard**: any move away with an edit — another category, account, page, the back button — asks «ذخیره نشده —
  بروم؟» (§3 Dialog's question pattern, `closeButton="none"`); a reload gets the browser's own question.
- **A block's title is a `<legend>` on its border** — a `<fieldset>`, so the block is a group of that name (UX-12B item 00;
  «حساب»'s guard, day rules and rules' banner too, his ruling of 2026-12-01). The account's facts, under its name, have no title.
- The account a category is about is the page's picker, over the pane wherever a block is one account's.
- **«ریسک هر نماد»** (RISK-FRAME-1, D-1207; `client/features/settings/symbol-risk/`): in «حساب», after «قوانین پراپ», a row
  per instrument of the picked account — the symbol left to right (`<bdi dir="ltr">`) over its two boxes, «ریسک هر معامله (%)»
  and «سقف ضرر روزانه (%)», the settings' own steppers at two decimals, empty for none; the first's placeholder is the
  account's limit, the second's «—». A risk above the account's limit cautions under its box and still saves (the account's
  applies); a risk above its row's day cap, or a box that is not a percentage, is the box's error and keeps «ذخیره» shut.
  Saved by the category's «ذخیره»: each changed row through its own route in the order shown, stopping at the first that
  fails, every box keeping what he typed, the rows read again whatever the outcome. No instrument: the root-cause line.
- Don't: a block with its own «ذخیره» unless it holds a secret or saves by rows; a second home for a setting.

### Status checklist («آیا همه‌چیز وصل است؟»)
Source: `client/features/terminal/checklist/Checklist.tsx`, `client/features/terminal/checklist/rows.ts`, `client/features/sizing/GateLine.tsx`
- One row per thing that must be connected, in a fixed order; each row is a `GateLine` (✓ / ⚠ / ✖ in the copy, the
  rule and ink of its mark — never colour alone), its label, its state in words, and **at most one action** under it:
  a link to the setting that fixes it, or one question. When what to do is in MetaTrader, the row's words say it and
  there is no button. **One exception: the send dialog's S7 ✖ of a send MetaTrader answered unclearly carries his two presses**
  (EXEC-SENT-1, D-1106) — its own question on a line under the row's sentence, from where its words begin, then the pair
  «در متاتریدر هست» «در متاتریدر نیست», `Button` `line`, a `--space-3` apart, wrapping inside the dialog; composed in the row
  (`PlanGateRows.tsx`' `SendGateRows`), never in `GateLine`. A row's state is a badge; what a read *did* (a confirmation written) is a toast (law 2).
- `rows.ts` decides, pure and unit-tested; the component only says it. The technical "why" goes in an InfoHint.
- Read on open and on «خواندن دوباره»; never on a timer. Don't: a second button with the toolbar's name; a row that
  changes something on its own besides the confirmations D-831 allows.

### Root-cause line
Source: `client/features/terminal/checklist/NoInstrument.tsx`
- When several places would each show a symptom of ONE cause, each shows the cause instead, as one line with one
  button to where it is fixed (D-833). In the day view it is said **once**, on the strip, and the other day-view
  places say nothing of their own; a dialog of its own (the sync panel, a card form), a hint (price alerts, the
  review) and Settings' «ریسک هر نماد» (RISK-FRAME-1) each say the same line. Claimed only when the cause is known — never while its read loads or after it failed.
- Today it has one cause: **no instrument on the account**. Don't: a fifth way of saying it; a line with two buttons.

### Source label and «قواعد اجرا» (PLAN-3)
Source: `client/features/plan-build/PlanBuildParts.tsx`, `client/features/plan-build/sourceText.ts`
- Every figure «ساخت #plan» prefills carries its source under its box (P2): «از سقف دیروز», «لبهٔ ناحیه + ATR×1.00
  (BLSH)», «سطح بعدی: …», «پنل», «قاعده: رنج». A figure that differs from its derivation reads «دستی» in the caution
  ink — compared, never flagged (D-838). Text only: nothing focusable between the prices, so Tab runs entry → stop →
  target → size (S3); «قیمت لحظه‌ای» sits above the three.
- «قواعد اجرا» is read-only and one shared block — the plan form, the plan card, the send dialog; a plan with no rule
  shows none. Its 1R line is the card's own entry and stop. An entry far from its level is a ⚠ row beside the plan
  gates (`ENTRY_FAR`), never one of them (P3).
- **The 1R target** (UX-8 A3, D-978; `client/features/plan-build/useOneRTarget.tsx`): an empty target box takes
  `2·entry − stop` once entry, side and stop are there and follows them until he types in it; its label reads «1R خودکار»
  while it does, and a small line «2R: <price>» sits under the box — shown, never stored, nothing focusable (S3).
- **A prep level's plan** opens with every box empty (UX-8 A1): the approximate figures are words in its text, so no
  label is drawn until a figure is typed.
- **The risk % a symbol's frame gives** (RISK-FRAME-1, D-1207, Q1 = A; `client/features/cards/risk/defaultRisk.ts`): a new
  plan on a symbol he framed starts at the smaller of its figure and the account's limit, and says «پیش‌فرض نماد» under the
  risk row, on the line of the lots' source label (`RiskDefaultNote`, text only, nothing focusable) — the calculator under
  its %. The percent follows the default while it still reads it (a symbol picked after the form opened, another after a
  reset, a late account) and is his once he types a percent or a size: the label goes. No frame: 1.00 %, never above the
  account's limit, and no label. A saved plan's own percent never moves.
- **The ceiling of a new plan** (SIZE-CEIL-1, D-1255; `client/features/cards/risk/CeilingLine.tsx`): on today's page a new plan
  with a symbol opens at the ceiling's lots, and one faint line under them says «سقف: 59.00 USD (1.00%) — قاب نماد», or why
  there is no new plan, or why it is not known. When the lots on screen risk more, it adds «بیشتر از سقف». Text only,
  nothing focusable, in the source label's look; never red, because it refuses nothing. A saved plan has no such line.
- **The day stop's offer** (SIZE-CEIL-1, D-1257; `client/features/day-end/DayStopOffer.tsx`): one quiet line on today's page with
  one ghost press at its end, «پایان روز؟», which opens the day's-end dialog with its reason picked. No money in it.
- Don't: a source only in a tooltip; a label on an empty box; a plan figure with neither a source nor «دستی».

### «تکثیر» — a plan duplicated in one press (PLAN-DUP-1)
Source: `client/features/plan-duplicate/DuplicateMenuItem.tsx`
- The first entry of a #plan's «…» (his ruling of 2026-11-25), over «برچسب‌ها» — one press, no form: a new open plan with every field
  of this one, drawn under it, never sent; the toast «پلن تکثیر شد» with «واگرد» for fifteen seconds. Nothing opens (D-1116).
- Whether it is offered is the server's to say, asked as the menu opens: **shut until it answers** — in its place from the first
  frame, so nothing moves under the pointer — and, not offered, shut with its reason in one `HeaderMenuNote`. **While the day is
  paused** (PAUSE-1, D-1124) shut with the pause's sentence instead; the menu stays open while a press is answered
  (`closes="when-answered"`), so a 409 `PAUSED` is said there, inline — never a toast of English.
- Drawn under its source it is an ordinary plan: its «متاتریدر», «لغو سفارش», gates and folded prices at full use — a nested row
  steps its type and its space down (`[data-nest]`), never what it offers.
- Don't: a form; a send, or a send dialog, opened by it; an offer decided on the page.

### «پلن از چت» — a plan written outside the journal, on the form and on a row (SCAN-2)
Source: `client/features/scan/inbox/ReadyRows.tsx`, `client/features/cards/kinds/plan/ready/ReadyPlan.tsx`, `client/features/cards/kinds/plan/outside/OutsideLine.tsx`
- **On the form a block opened** (D-1267), at its top until it is saved: two small lines, where the figures came from and how old the
  read behind them is **now**. Over five minutes, or once the block's expiry has passed, the line is in the warning colour, in
  words; nothing is shut by either. Under the ceiling's line, the three sizes in one line: the block's, the journal's, whose is applied.
- **The row** (D-1271), on today's page only, over the day's cards, the newest three of the folder and «و N پلن دیگر» under them:
  the title and the symbol, side and lots; the prices as the folded plan's pair draws them; the play and the expiry on the broker's
  clock; the two halves when there are two; the structural cancel with its reason, the invalidation and the notes; then
  the lines the form has. Under the play and the expiry, in the same quiet ink, the grade the rules give and the plan's own risk
  percent, as the save writes them (his ruling of 2026-12-28); a grade not known yet is not drawn.
  Three presses at `sm`: «ذخیره و ارسال…» primary, «باز کردن در فرم» secondary, «کنار گذاشتن» ghost. A shut press stays in the Tab order (`aria-disabled`) and its reason is a line of the row, named by `aria-describedby`.
- **In Settings → «حساب»**, under the folder's switch while it is on: the folder, today's counts and the last refusal, in the hint's look.
- Don't: a send from the row; a reason only in a tooltip; a count, a badge or a sound for a new file; a row while the switch is off.

### «تریگر زد» — a prep plan's send waits for its trigger (UX-8 A2)
Source: `client/features/plan-trigger/TriggerPress.tsx`, `client/features/plan-trigger/trigger.ts`
- On an open plan made from a prep level and not yet stamped, a secondary `sm` «تریگر زد» stands where «ارسال» would —
  the same slot, so nothing moves (D-978). One press stamps the minute; «ارسال» then takes the slot with «تریگر: 10:42»
  beside it in `--text-secondary`, `--text-xs`, tabular. For fifteen seconds the deletion strip's look (`UndoDeleteStrip`'s
  sheet, P5) says «تریگر 10:42 ثبت شد · N ثانیه» with «برگرداندن» as its primary and × to close.
- **Where the slot is** (UX-11A2 item 7, D-1035): the card's one primary while the account's switch is on (§4 «سفارش
  پلن»), the body's offer row while it is off; the stamp's line is the body's either way, and the strip outlives the press.
- The lock is the server's (S1 `awaiting-trigger`): the missing button is a courtesy, never the gate.
- Don't: a confirm on the press (it is undoable — rule 6); «ارسال» drawn before the stamp; a timer that pauses.

### Inactive plan (UX-8 A6)
Source: `client/features/cards/kinds/plan/inactive.ts`, `client/features/cards/kinds/plan/View.tsx`
- A plan he marked «از دست رفت» or set aside («کنار گذاشتم», his or the morning sweep's) — and since UX-11A1 (D-1029)
  one whose time ran out («منقضی شد») or that closed by itself («بسته شد»), and since PLAN-CANCEL-1A (D-1045) one its
  structural cancel voided («لغو ساختاری») — is drawn with `CardShell`'s
  `tone="inactive"` and a chip in the header's meta — a hairline in `--border-strong`, `--text-secondary` at `--text-xs`,
  `--radius-sm` — saying «از دست رفت», «کنار گذاشته شد», «منقضی شد», «بسته شد» or «لغو ساختاری» (law 1: the words, not the
  ink, say it).
  Its line under the body stays as it was, with its undo.
- Broker-closed plans keep their look; open and filled plans keep their tone and take their ground (§4 «A card's outcome ground»,
  UX-11 items 16 and 17) — an inactive plan never does.
- Don't: opacity; a fill; the loss red; muting a plan the broker closed.

### A card's outcome ground (UX-11 items 16 and 17; UX-13 item 2)
Source: `client/features/cards/kinds/outcomeGround.ts`, `client/features/cards/kinds/plan/ground.ts`,
`client/features/cards/kinds/trade/ground.ts`, `client/features/cards/kinds/result/ground.ts`,
`client/features/cards/kinds/trade/outcome/useTradeOutcome.ts`, `client/features/settled-link/SettledTradeLine.tsx`, `shared/plan-outcome.ts`
- **One rule for the figure** (`outcomeGroundOf`): profit or loss by its sign, none at exactly 0, none while it is veiled.
  Each kind says which figure, and when.
- **One reading, two marks** (D-1065): `usePlanTrade` reads the plan's trade on the day (B4's rule, same day), what became
  of it (`planOutcomeOf`: none · open · closed whole, with its net and the day of its last close) and that day's veil; the
  plan's trade line and its ground both read that one answer, so they never disagree.
- **Its ground** (`planGroundOf`, in this order): an inactive plan — plain; a trade closed whole and not veiled — profit
  or loss by its net's sign, **none at a breakeven** (his answer); a trade still open or part-closed, or a veiled day —
  plain; no trade yet and **its order in MetaTrader** (his answer: the journal's order sent or placed within its life, his
  «دستی گذاشتم» hold, or the sync's ticket, while the plan is open — `CardList`'s `order`) — breathing; else plain (a plan
  not yet sent stays still).
- **Its words** (law 1): the line «پر شد: معاملهٔ 16:04 · +125.50 USD · رفتن به معامله» — the net through `Money`, signed
  and toned, `data-plan-net`; «••••» while that day's balance is hidden (`Veiled`); no figure while the trade is open.
- In «فشرده» the ground is the row's one mark of a live order (UX-11 item 15's (d)).
- **A #trade** (UX-13 item 2, D-1151): its whole net's sign once closed whole — `planOutcomeOf`, its plan's own reading, so
  the two wear one colour; plain while open or closed in part, typed, at a breakeven, or while the day of its LAST close is
  veiled. **One reading** (`useTradeOutcome`): its outcome line, its ground and its compact figure read the same closes and
  the same veil, so they never disagree. In «فشرده» its one figure (Q3 = B, ruled): «خالص +0.38» — the whole net, signed
  and toned, no currency (as a result's), «••••» while veiled, nothing until closed whole — never the part-closed net.
- **A #result**: its OWN figure's sign — the amount printed on it, never its trade's net (they differ in sign on 4 of his
  140) — once its trade is closed whole (`useResultTrade`) or when it settles none; plain while its trade is still open,
  when the day does not hold its trade, at a flat close, or veiled.
- Don't: a ground decided by the shell; a tint without its words; a tint on a veiled day; a ground on an inactive plan; a
  colour of its own (tokens only); a result tinted by its trade's net.

### A live trade's sign (UX-13 item 3)
Source: `client/features/live-trade/liveSign.ts`, `client/features/live-trade/LiveTradeSign.tsx`,
`client/features/cards/kinds/trade/ground.ts`, `client/design/icons/drawings/activity.tsx`, `client/design/icons/drawings/unplug.tsx`
- **Is this #trade open in MetaTrader now?** (his Q1 = A, the week note's item 10, D-1165) — one answer (`liveSignOf`, pure),
  three faces: **live** — Lucide `activity` in the kind's chip, `--text-secondary`, and the row **breathes** (the plan's
  `breathing` ground); **cannot be told** — Lucide `unplug` in `--caution`, **still**, the row plain; **ended** (closed whole,
  or typed) — nothing, and a trade closed whole keeps its outcome's ground (§4 «A card's outcome ground»). No green, no red:
  the sign says "open" or "not known", never a result.
- **Live only when every part is known**: the journal holds it open, today's OWN guard read (`todaysStatus`, D-1161) is a
  read of its account, the page's ONE freshness of THAT read is within 20 s (`MtReadScope`'s one timer — 20 000 ms fresh,
  20 001 not), and the read's open tickets name its position. Any doubt is «cannot be told», never live.
- **In the chip, in every density** (`CardShell`'s `sign` slot): after the kind's name, inside the chip's box — the
  actions never cover it (D-762) — at the feed's 12 px. Its name and tooltip say the state and the read's time
  («در متاتریدر باز است — آخرین خواندن 14:22:05»); no Tab stop — the read itself is «آخرین خواندن از متاتریدر»'s to say.
- It keeps no clock and reads nothing of its own: the day's one guard read, the page's one freshness.
- Don't: a green or red light; a sign on a closed trade; "live" from a count of positions, or from another read's
  freshness; a timer of its own; the sign outside the chip's box.

### A folded plan's prices — the pair (UX-12 item 10)
Source: `client/features/cards/kinds/plan/prices/PlanPrices.tsx`, `client/features/cards/kinds/plan/prices/planPrices.ts`
- A folded #plan («متوسط») says `E 3607.35  SL 3611.63  TP 3598.80` in CardShell's `glance` (§3): entry, stop, target (and
  `TP2` on a two-target plan), in that order, at the symbol's decimals; a price it lacks is left out, never a dash (P1); no definition of its symbol, no price.
- **The pair** — the one way of writing figures side by side on one line: a short mark in `--text-faint`, its figure in its own
  ink at `--weight-medium`, tabular, `--text-sm`; `--space-3` between pairs, **no mid-dot**; a pair never breaks, the line
  wraps between pairs. The mark carries the meaning, the ink only repeats it (law 1).
- **The pair in a Farsi line** (GUARD-BOX-1 C1, D-1139 — the edge-health line, «سلامت لبه 60 روز −4.01R  20 روز ترند  افت 9.78%»):
  the name may be words («افت», «روز ترند») and comes in the order the language reads — name first, or **figure first**
  («20 روز ترند»); a figure with no name of its own stands alone («−0.35R» after the gap's money). **Each figure is its own
  left-to-right isolate** (`ltr()`, a `<bdi dir="ltr">`) — a signed figure with its unit as one («−42.00 USD», «9.78%») — so its
  sign and its unit never leave it; unisolated, the bidi algorithm moved his R figure's minus onto the day count and the %
  to the number's left. No shelf component (a local pair class per feature until a third caller); the words are the
  approved sentence's, « · » replaced by the gap. An ATTRIBUTE that carries a figure (a native `title`, an `aria-label`)
  cannot hold a `<bdi>`: it isolates with `ltrPlain()` (U+2066 … U+2069) — attributes only, never rendered text (D-155).
- One `<bdi dir="ltr" role="group">` in either language (prices are a mirroring exception, law 5), named by the card's own
  captions («قیمت ورود 3607.35، حد ضرر 3611.63، حد سود 3598.80»). An inactive plan's three inks are `--text-secondary`.
- Don't: on an open or a compact card, on a #trade; a copy press on it (the open card's figures copy); the profit colour.

### «هدف دوم» — a plan's second target and its halves (PLAN-PARTS-2, D-1236)
Source: `client/features/cards/kinds/plan/parts/TargetTwo.tsx`, `client/features/cards/kinds/plan/parts/PlanHalves.tsx`
- **The press**: a ghost `sm` «+ هدف دوم» at the end of the target's own label line, once the first target is there. It takes
  no height and comes before the three prices in the tree, so Tab still runs entry → stop → target → size (S3).
- **The row**, under the prices and their notes: «هدف دوم», «حجم نیمهٔ اول», and the second half as a figure (`<output>`), the
  total less the first — one number is his. A ghost × at the row's end removes it. The first half follows the total until he
  types one. Tab passes through the row's two boxes on a two-target plan alone.
- **The card**: one line per half, as the pair (its name, then size, target, R:R), then two lines at `--text-xs` in
  `--text-secondary` for what stays his by hand; one order strip per half, and no copy icon on the plan's own size or
  target (D-1249). In the send dialog: §4 «سفارش پلن». The folded card adds `TP2` after `TP`, in its ink.
- Don't: a second-half box; the row on the fast plan, a #trade or the calculator; anything of it on a one-target plan's card.

### «پایان پلن» — how he ends an open plan, one control (UX-11A1 items 1 + 8)
Source: `client/features/plan-closure/ClosureControl.tsx`, `client/features/plan-closure/ClosureLine.tsx`, `client/features/plan-lapse/HandHold.tsx`
- In the plan's body, in the offer row where «از دست رفت» stood (D-1029): a ghost `sm` «کنار گذاشتم» — one press, as the
  header button it replaces — and, a `--space-hairline` from it, a ghost `sm` ▾ named «بستن به شکل دیگر» (its tooltip the
  same words) opening the card «…»'s list (`HeaderMenu.module.css`, as the theme menu reuses it): «منقضی شد» · «از دست
  رفت». Not in the header: the «…» overflow presses a hidden button and cannot open a menu.
- Every press is undone from the line it leaves («باز کردن دوباره», or «برگرداندن» for «از دست رفت»), so none asks a
  confirmation (rule 6); a refusal is the server's sentence in a toast (D-818). A plan holding a MetaTrader ticket keeps
  «از دست رفت» alone — the broker's own state closes it.
- The line: «ساعت 12:58 منقضی شد.» / «ساعت 13:30 خودش بسته شد — فرستاده نشد.» (or «— فرستاده شد و رد شد.», «— سفارشش تمام
  شد و دوباره فرستاده نشد.», read from the plan's own orders — the lapse rule, D-1030), `--text-xs`, `--text-secondary`, as
  «کنار گذاشته شد»'s.
- Beside it, while the account's switch is on, the manual «ثبت معامله» as a ghost `sm` — the lesser place the send had, since
  the send is the card's primary now (UX-11A2 item 7, D-1035; §4 «سفارش پلن»).
- **«دستی گذاشتم»** (UX-11A2, D-1037), after the control: a ghost `sm` press, named «این پلن را دستی در متاتریدر گذاشتم — باز
  بماند», that holds a plan he placed by hand open to its trading day's end; held, one line at `--text-xs` in
  `--text-secondary` — «دستی در متاتریدر گذاشته شد · 10:42 — تا پایان روز معاملاتی باز می‌ماند» — and a ghost «برداشتن». Not
  on a plan holding its MetaTrader ticket. Neither press asks (each undoes the other).
- Don't: a confirm; a fourth way in the menu; the control on a folded card's summary (it is in the body).

### «سفارش پلن» — an open plan's one primary, and its order's line (UX-11A2 items 7 and 11)
Source: `client/features/plan-executor/OrderPrimary.tsx`, `client/features/plan-executor/primaryFace.ts`, `client/features/plan-executor/useDayOrders.ts`, `client/features/plan-executor/ExecutorLine.tsx`, `client/features/plan-executor/EditConditionsDialog.tsx`, `client/features/plan-executor/DoubtAnswer.tsx`, `client/features/plan-executor/settleWatch.ts`
- **One button with two faces, never both** (his ruling of 2026-11-19 13:01, D-1035), in the card's header where «ثبت
  معامله» stood (`CardActions`' primary, priority 0): «متاتریدر» with the rocket — named and tipped «ارسال به متاتریدر» — while
  the plan has no live order; «لغو سفارش» while it has one, one press. A secondary `sm` either way.
- **Its states** (`primaryFaceOf`): the switch off — «ثبت معامله» stays the primary (his answer); a prep-born plan before
  its stamp — «تریگر زد»; an order written and not yet answered — «لغو سفارش» shut (a cancel could overtake its PLACE); a
  cancel written and not yet answered — «در حال لغو» shut, for at most `CANCEL_ANSWER_MS` (15 s); **a cancel refused, or
  unanswered past that bound — `retry`: «لغو سفارش» open again, the same words and look as a placed order's** (EXEC-CANCEL-1,
  D-1087; his press writes a new cancel); an ended order — «متاتریدر» again; a filled one — nothing.
- **The status line under the body** keeps the order's time and conditions and no button of its own — but a doubt's two
  presses (below), as «تغییر شرط‌های لغو» is one. **Its orders are watched once for the day** (`useDayOrders`, ORDER-END-1 part 1,
  D-1111): one timer and one read at the day's level while any of them may still move, none otherwise, and each change re-reads
  the day — so the face and what the row says follow an order's end in every density, with nothing open and no reload. A cancel past the bound with no answer reads «لغو 12:26 — پاسخی نیامد»; a
  refused one «لغو رد شد: …» with MetaTrader's own reason and code (D-1088). **A journal cancel says which of its tries it
  is** (EXEC-CANCEL-2, D-1100): « · تلاش 2 از 4» after it — open, refused or carried out; its first only when refused with a
  try to come; never on his own. It states the try, never a promise of the next.
- **While a cancel waits, the primary watches it itself** (EXEC-CANCEL-1, D-1089) — in every density, folded too: one read
  at the bound, no poll. Two `error` toasts, each once per cancel and never on a reload: «متاتریدر لغو سفارش … را نپذیرفت: …
  — سفارش هنوز در متاتریدر است.» (his refusal, or the journal's last — a code no try can change; at its last try «ژورنال 4
  بار تلاش کرد و …» — the desktop window says the same, §4 «Tip»; a journal refusal with a try to come is said by the line
  alone) and, for his own cancel only, «لغو سفارش … تا 15 ثانیه پاسخی نگرفت — …» — never a claim that the order is gone.
  Quiet while «تغییر شرط‌های لغو» is busy: its dialog speaks for its cancel. **His press refused** (409 — a journal try in
  flight, or the order no longer live; a folded card's face can lag): one `error` toast «این سفارش همین حالا لغو نمی‌شود — …»
  and the day read again, so the face shows «در حال لغو» or the order's end.
- **«تغییر شرط‌های لغو»** (item 11, his ruling of 13:20, D-1036): on a placed order with no cancel written, the line that says
  how its time is kept is a ghost `sm` button — its own words, the pencil before them, named «تغییر شرط‌های لغو: …» and
  tipped so — the line's quiet type kept (`.kindPress`). It opens a `Dialog` `standard`: one line in `--text-secondary`
  saying the order is cancelled and the plan sent again, and what is left if the second send is refused; «شرط‌های لغو»
  opened on the order's own end and level; the gates that would refuse the send in its place (✖ only, the send dialog's
  words); «انصراف» and the primary «لغو و ارسال دوباره» (shut while nothing changed). While the server does both halves (up
  to 30 s) a `role="status"` line says so and Esc or × ask first. Sent: a toast, and the card's line is the new order's.
  Anything else: its sentence stays in the dialog in `--danger`, `role="alert"` (D-818). The send list names the cancel a
  change made «تغییر شرط‌ها».
- **A send MetaTrader answered unclearly — a doubt** (EXEC-SENT-1, D-1106; his ruling of 2026-11-25 14:37): the line after the
  refusal's words says « — شاید گذاشته شده باشد · ژورنال دنبالش می‌گردد (آخرین خواندن معامله‌ها 13:06:40)» — **the read named is
  the DEALS', kept until something happens; the account's 5-second read has its own words, never these** — and under it the
  pair «در متاتریدر هست» «در متاتریدر نیست» (`DoubtAnswer`, `Button` `line`: the sentence's type and ink). The send dialog's S7 ✖
  says the same and carries the same pair (§4 «Status checklist»), and reads itself again every five seconds while it waits.
  «نیست» is one press. «هست» opens, in place, «شمارهٔ سفارش در متاتریدر» — digits only, `dir="ltr"`, `inputMode="numeric"`; at
  390 px a line of its own — with «ثبت» and «انصراف»; Enter records, Esc closes the field alone. His word not recorded: an
  `info` toast when the journal had just settled it, the field's own error for a number that is not this plan's, an `error`
  toast for a «نیست» its read does not agree with. Another card holds the order: its sentence, in place of the pair.
- **What settled an order is said with it**: « · ژورنال در متاتریدر پیدایش کرد 13:06» or « · به گفتهٔ شما 13:06» after a found
  one's own words; «گذاشته نشد — ژورنال در متاتریدر نیافت 13:07» or «گذاشته نشد — به گفتهٔ شما 13:07» in place of the refusal. An
  adopted order with a price condition, or whose time the broker does not keep, says in a line of its own what the executor
  does not watch for it — and, for its time, that a stopped day leaves it past it. Two of the plan's orders live at once (only
  a turn-up can make them) is a `role="status"` line; one that turns up after «گذاشته نشد», an `error` toast, once — the desktop
  window's own sentences (§4 «Tip»).
- **The figures of the send dialog's rows are isolated left to right** (`ltr`, D-163; GUARD-BOX-1's ask): money and R:R, in
  both languages, in the dialog, the change's dialog and the plan form alike.
- **A two-target plan in the send dialog** (PLAN-PARTS-2, D-1237; `PreviewNumbers.tsx`): entry and stop as before, then a table — a
  row a half (target, lots, R:R, risk), and «مجموع دو نیمه» under a `--border` hairline, semibold: the plan's lots and risk, which
  are what S3–S5 judge. No sum of the R:R. The rows stay ten; S2 says each half's R:R and, in brackets, their average, which it
  does not judge. One «ارسال» places both halves (D-1238). Don't: the table on a one-target plan; an eleventh row; a press per half.
- **A two-target send on the card** (PLAN-PARTS-2, D-1239; `ExecutorLine.tsx`): one status line a half, «نیمهٔ اول: …» then «نیمهٔ دوم:
  …», each with its own doubt presses; a half refused or never sent beside a live one is in `--danger`. Time and price, which both share,
  once under them, with no pencil: one `--text-secondary` line says to cancel and send again. One «لغو سفارش» for both. «فشرده»'s
  ended mark says both halves, joined by « · ». A half left waiting when R6 is at its most (D-1242) keeps its ordinary line. Don't: a cancel or a send per half.
- **S3 on a symbol he framed names both of its figures** (RISK-FRAME-1, D-1207; FARSI §177 rows 8–9): the risk to the stop
  against the symbol's per-trade cap, and the risk with both commissions against the account's — so the dialog never shows
  two risk figures without saying which is which. Its ✖ says which cap; with no limit on the account, the ✓ is its first
  clause alone; a symbol with no frame keeps the one figure, as before. «اصلاح» opens on the risk %.
- **The dialog has ten rows; what MetaTrader holds waiting is said in them** (RISK-FRAME-1 session 2, D-1209; FARSI §178): S5
  names the pending orders it counted («ریسک باز با n سفارش معلق: …»), S4 a capped symbol's room («جای امروزِ {symbol} …»), S10
  the leg or the order that holds the next one back, by its MetaTrader number or the `H#…` of a send not yet answered. Each
  unknown is its own ✖ row (not read, a stopless order, an unpriced symbol, another scale, a position the guard has not read);
  never a toast, never an alert — the rows are the whole answer. «اصلاح» opens the risk % beside S4's and S5's ✖ as before;
  S10's has none (nothing in the plan changes it). The plan form draws S1–S6 only and says once, under them, «فقط پوزیشن‌ها —
  هنگام ارسال سفارش‌های معلق هم شمرده می‌شوند», only where a clause counts orders at the send and the guard reads the account.
- **«پنل» says whose room is gone** (the rider, §178 row 23): «سقف ضرر روزانهٔ {symbol} پر شده است» when the symbol's own day
  cap is full, the budget's line when R9's is, both when both — a `role="status"` line each, as the block's other reasons.
- **An ended order on a compact row** (ORDER-END-1 part 1): «فشرده» draws no line, so one `square` glyph (12 px, the secondary ink)
  stands after the kind's name, inside its chip — which the actions never cover (D-762) — named and tipped by the line's own
  words («برداشته شد: Bid به 3564.50 رسید · 13:10 بروکر»). Nothing while the order is live (the primary says that), nor in the
  other densities (the line says it): `OrderEndMark`, through CardShell's `fold.mark`.
- Don't: both faces at once; a confirm on «لغو سفارش» (it removes an unfilled order — E-3); the send beside a live order;
  a live order's conditions changed in place (no OrderModify — cancel and send again, in his one press).

### A #result's trade, and the pair under the pointer (UX-8 B4)
Source: `client/features/settled-link/SettledTradeLine.tsx`, `client/features/settled-link/pairs.ts`
- Under a #result whose #trade is a card of the same day: one line in `--text-secondary`, `--text-xs` — «از معاملهٔ 10:55»
  and a ghost `sm` «رفتن به معامله», which goes to the trade unfolded and flashed, as a feed line does (FIELD-1G). Another
  day's trade, a deleted one, or none: no line. In the bin, the time without the press.
- The pointer on either card outlines the other: a 1-px `--border-strong` outline inset on its row (`data-pair`), on every
  result of a trade closed in parts. Nothing moves, nothing is reordered.
- **The same line between a #plan and the #trade recorded from it** (UX-9 4d, D-1012), by the same rule: «پر شد: معاملهٔ 16:04»
  and «رفتن به معامله» on the plan (its earliest trade of the day), «از پلن 16:02» and «رفتن به پلن» on the trade
  (`PlanTradeLine`, `TradePlanLine`, `data-plan-link`); the pointer on either outlines the other.
- Don't: a colour of money for the pair; a line to another day; drawing the result under its trade (that is attach's).

### A silenced alert (UX-8 B1)
Source: `client/features/live-guard/AlertRow.tsx`, `client/features/live-guard/alertFold.ts`, `client/features/live-guard/MuteTodayToggle.tsx`
- **Its switch is the alert's voice** (DESK-NOTIFY-1B, D-1137): the `Speaker` at the line's end — on while the alert may reach
  him; pressed, the crossed speaker one step fainter, its tooltip «ساکت تا پایان روز بروکر — برای شنیدن دوباره بزنید.» — never
  the words on the line. Its 24-px box is centred on the 11-px line (a box with no text has no baseline) and its glyph stays
  inside the line's height. Offered only on a line that reached the Telegram step, as before.
- After silencing, the alert's line stays in the day's list in `--text-secondary` at regular weight, and is not
  pinned while the list is folded; for R29, the mood gate's banner is not drawn for the rest of that broker day. The rule
  still holds (S6): silence quiets the voice, never the gate.
- Don't: removing the line; a strikethrough; hiding the gate's row on the send dialog.

### A voice: the speaker (DESK-NOTIFY-1)
Source: `client/design/Speaker.tsx`, `client/features/settings/voices/VoicesBlock.tsx`
- **One meaning: "this makes a notice or a sound"** (D-1096). Wherever he turns a voice of the journal on or off, it is a
  `Speaker` (§3) — never a word button, a checkbox or the bell (the bell stays the bell: reminders and price alerts, and
  NOTIF-1's centre later). Where it stands alone — a line, a box's head — its words are only in its tooltip and name.
  **In Settings a switch keeps its name as the row's text**, the speaker at the row's end (scope-warden's cut 1):
  ```
  اعلان‌ها
    صدای پر شدن پلن                        [volume-2]
  ```
  the name 13 px `--text-secondary`; applied as pressed (`instant`), outside the category's «ذخیره».
- **No switch is the desktop door's** (D-1095): each voice checks its own before it speaks. EXEC-CANCEL-1's refused-cancel
  window has none, by his ruling — it is about a live order.
- Its users are listed here as they are built: **Settings → the account → «اعلان‌ها»** (D-1097) — «صدای پر شدن پلن», on by
  default, the account's on the server (0084), and «اعلان پایان سفارش پلن بدون پر شدن» (D-1138, 0090), on by default; **the signals box's head** (D-1136) — today's box only, off by
  default, no Settings row; **an alert's line** (D-1137, §4 «A silenced alert»); **Settings → «ژورنال» → «نکته‌ها»**, the
  rotation's window, and **Settings → «هشدارها» → «صدای شرط‌های پلن»** (D-1137) — voice rows, kept by the category's «ذخیره»
  as before. The Settings rows share one style, `Settings.module.css` `.voiceRow` / `.voiceName`.
- **A voice's test** (his ruling, item 6; D-1137): a press that turns a voice ON plays **its own** sound once, at half its
  loudness (`client/app/voiceTest.ts`) — the fill's chime or an order end's own sound (the very bytes the window plays,
  `shared/sound/chime.ts`), after
  the journal has said it is on, never in the simulator; the conditions' tone, at once. A voice with no sound of the journal's
  plays nothing: the signal's and the tips' windows, and an alert's voice (Windows' toast and the phone's push).
- **Named and not converted** (D-1137): Telegram per rule and its levels (the `telegram` module's routing; NOTIF-1 rebuilds
  the channel), a #note's reminder and the wait box's «یادآوری در پایان» (the bell's — a reminder, not a voice), «نادیده» on
  R22/R23 (its meaning is "this release does not concern me"), and price alerts (they speak through the alert's line).
- Don't: a voice switch with visible words outside Settings; "off" drawn by colour alone; a second off ink.

### Mistake suggestion and the mistakes box (SMB7-A)
Source: `client/features/cards/kinds/trade/review/MistakeSuggestion.tsx`, `client/features/mistakes-box/MistakesBox.tsx`
- **The suggestion** — a mistake a closed #trade's own facts suggest (D-927): one row per tag on `--bg-raised`, a
  hairline, and a 3-px inline-start rule in `--caution`. The tag's words as a question, **«ثبت این اشتباه» the one
  primary `sm` Button**, «نه» a ghost beside it. Two named layouts: `folded` (the folded card's one line, no evidence) and
  `full` (the evidence after the question, `--text-secondary`). Either answer is remembered in this browser; a failed
  save is a toast and the row stays. Never applied without his press; never on an open trade.
- **The mistakes box** — «اشتباه‌های این روز», the side column's first box, drawn only when a trade of the day shown
  carries a `core` tag: a row per trade (time · side · symbol), each tag at `--text-lg`, semibold, in `--caution` with
  its ⚠, behind a 3-px `--caution` rule; a press goes to the card. Folded: a ⚠ rail with the count.
- Don't: the loss red, a filled surface or motion for either (a reminder, never an alarm — law 1, law 8); a tag
  applied by the journal; a suggestion stacked in a dialog (P4).

### Context questions (SMB7-B)
Source: `client/features/trade-context/ContextAsk.tsx`, `client/features/trade-context/ContextViews.tsx`, `client/features/trade-context/flow.ts`
- **Where**: under an open #trade's card, outside its fold (where «حالت الان؟» sits under a result), built by the list,
  never on a mechanical row. **The offer** is one calm row in `--text-secondary`: «کانتکست این معامله — 5 سؤال», a
  primary `sm` «شروع» («ادامه» over a draft) and a ghost «رد کردن». It opens only on his press, and is not drawn while
  any dialog of the journal is open — the order entry (S5, D-921).
- **One question per screen** (P4) on `--bg-raised` behind a hairline in `--border-strong`: «سؤال N از 5», the question
  at `--text-lg` with its glyph, three answers — key, glyph and word, never a glyph alone (law 1) — the one he gave
  before stepping back `aria-pressed` with the raised-hover fill, then the keys line and «رد کردن». The part holds the
  focus while open and answers its own keys (`data-own-keys`): 1 / 2 / 3, the arrows by the page's direction, Esc back
  to the row. Instant, no motion of its own.
- **Answered**: one read-only line in the card, as quiet as the stamp line — «کانتکست: حرکت تازه بله · حجم خیر · …».
- Don't: a dialog, or anything that opens by itself; colour of its own; a tip's look (it is his record, asked once);
  the questions on a #plan or a #live.

### The fast plan — a form asked one slide at a time (FAST-PLAN-1)
Source: `client/features/cards/kinds/plan/fast/FastPlan.tsx`, `client/features/cards/kinds/plan/fast/AskedSlide.tsx`, `client/features/cards/kinds/plan/fast/OptionalSlide.tsx`, `client/features/cards/kinds/plan/fast/QuickExpiry.tsx`, `client/features/cards/kinds/plan/fast/Tiles.tsx`, `client/features/cards/kinds/plan/fast/slides.ts`, `client/features/cards/FastWayInButton.tsx`
- **A second layout of one form, never a second form** (D-1210, D-1213): the slides draw the plan form's own boxes over its own
  state, draft and save. A rule of a plan is never written on a slide. Another kind that wants slides adds `Slides` to its
  registry row and reuses `slides.ts`'s shape.
- **The way in**: the `zap` icon, no label, right after its kind in the day's bar, and the key `F` (its tooltip says both);
  `aria-disabled` with the reason while the day is paused or over — and while the day loads, never `disabled`: the slides give
  the focus back to it, and a disabled button drops it and leaves its tooltip standing.
- **One question per slide** (P4) in a `Dialog`: the symbol; the play over the side; the entry; the stop; the target; then the three he may pass
  empty. Above, a
  hairline per question, filled to this one (decoration). The slide's height is reserved, so the buttons stay under the hand.
- **`Tiles`** — a radio group whose choice is a press: 44 px, `--border-control`; the chosen one by a filled ring, the raised
  ground and weight, never colour (law 1). One tile in the Tab order; ↑ / ↓ walk them, Enter chooses. A side is never pre-chosen.
- **A price slide** is the form's `PriceField` at 44 px and `--text-lg`, focused with its text selected, so a paste replaces it.
  Its notes stand side by side with a gap («1R خودکار», «2R: …»).
- **A step**: a pasted price the box accepts, Enter, a pressed tile or the next icon — one forward step. A refused answer stays
  and says why under itself (`role="alert"`). ← / → walk the slides by the page's direction, from a box only at the edge of
  its text (its own direction: «چرا» starts on the right in Persian), and never save.
- **The risk slide** comes only when a check fails: the form's own risk-and-size block with the failing rows alone, each
  turning to its tick in place; no line about the rows that are not there.
- **The three optional slides** (D-1229) — the structural cancel and «چرا», the expiry, the invalidation: the form's own parts
  (`plan-cancel`), one a slide, under a quiet «اختیاری». Each is passed empty; a refused answer stays, as everywhere. The last,
  empty, has nowhere to go on to: its next icon is shut and Enter brings the focus to the last press; filled, a step forward is
  the last press. A figure pasted moves on only where the slide has one box.
- **The quick expiry** (D-1230): `Tiles` under the expiry's box, half an hour to four hours from now, each with the broker's HH:MM
  it writes at its end; a press is the answer and the step. None past the day's last sendable minute, none without the broker's
  clock of today — then the box alone.
- **The last press** (`primary`) is shut until the first optional slide: «ارسال به متاتریدر» saves and opens the send dialog, where
  «ارسال» stays his (E-1); «افزودن پلن» where the account only saves.
- **Motion**: a slide comes in from the side the step went to, 150 ms on `--ease-out`, mirrored by direction; none under
  `prefers-reduced-motion`.
- Don't: a check list on a slide; a slide naming what was chosen before; pictures or notes; a send without the dialog.

### After a result — the questions at the close (HOUG-1)
Source: `client/features/after-result/AfterResultHost.tsx`, `client/features/after-result/AfterResultDialog.tsx`, `client/features/after-result/QuestionViews.tsx`, `client/features/after-result/AfterResultLine.tsx`, `client/features/after-result/flow.ts`
- **The one dialog that opens by itself** (D-1024, the owner's rulings; §9 S5): when a position MetaTrader held closes
  whole on his WORK account (`shared/after-result/closing.ts`) — never over another dialog (it waits), never in the
  simulator. A `Dialog` `standard`; the title one line, «پس از نتیجه · HH:MM · side · symbol», no money.
- **One question per screen** (P4), the SMB7-B slide's anatomy without its frame: «نتیجهٔ 1 از 2 · سؤال 1 از 3» in
  `--text-secondary` at `--text-xs`, tabular; the question at `--text-lg`; the answers as bordered buttons
  (`--border-control`) — key, words and, for a mood, its icon (law 1); the keys line. «حالت الان؟» (8), «طبق پلن؟» (3),
  «چه چیزی مرا وارد کرد؟» (6) — only what is missing, the trigger only where asked. A press writes at once; a failure is
  an error toast and the screen stays. **The focus is on the first answer on every screen** — at the open, after each
  answer, after a failed write, on the way back from the warning — so a digit is heard on every question, not only the
  first (D-1099).
- **Trades that closed together are one screen** (UX-12 item 8, D-1094): a pyramid's legs, and the results of one plan
  in the queue together. Under the counters, one quiet line in `--text-secondary` at `--text-xs` names them — «2 معامله ·
  14:39:06 0.08 · 14:39:11 0.09», each trade's close on his clock to the second and its lots, Latin tabular in a
  left-to-right isolate — and ends with a ghost `sm` «جدا پاسخ می‌دهم», which gives each trade a screen of its own. Each
  answer goes to every trade of the screen still waiting for it, in one write — all or none. The counters count screens.
- **Esc and × turn it to the warning**, inside the same dialog: «بی‌پاسخ می‌ماند:» and the questions named, «و N نتیجهٔ
  دیگر», when they come back; «ادامهٔ پاسخ» the primary, «بستن بدون پاسخ» focused so Enter closes; no × on the warning
  (the discard prompt's rule), Esc back to the questions.
- **Under a closing result**, outside its fold: one quiet line at `--text-xs` in `--text-secondary` — «حالت: … · طبق پلن:
  … · ورود: …», «—» for what is unanswered — and a ghost `sm` «پاسخ دادن» while today asks it. **Under «روز تمام شد»**: a
  strip row «پاسخ‌های مانده: N نتیجه» with a secondary `sm` «پاسخ دادن».
- Don't: a dialog over a dialog; a close with no warning; colour or motion of its own; money; asking a part close.

### Pre-market routine (SMB7-C)
Source: `client/features/routine/RoutineRow.tsx`, `client/features/routine/RoutineFlow.tsx`, `client/features/routine/RoutineSteps.tsx`, `client/features/routine/flow.ts`, `client/features/routine/IdentityHeader.tsx`
- **Where**: today's tab only — never on another day, never in the simulator. **The offer** is one row **at the date
  row's far end**, opposite the date (UX-11 item 20, D-1081; `DayCaption`'s end place, which keeps the small button's
  height on every day, so the cards start at one height): «آیین پیش‌بازار — 5 مرحله», the hint «تا 10:30 بروکر» in
  `--text-faint` (S4: a hint, never a block) and «شروع آیین» («ادامهٔ آیین» over a place he left). **Its weight is the
  clock's** (his ruling 2026-11-19 17:22, `routineWeight`): before the broker's 10:30 (`DayRoutineView.deadline_at`, by
  the measured clock) and unfinished, the one visible cue — the words in `--text-secondary`, a secondary `sm` button;
  after it, or with no clock to say, quiet — `--text-faint`, the press a `ghost line`; re-read each minute. The open flow
  is drawn among the day's top rows (after «یک کار برای فردا», before the tips). It opens only on his press, and
  **nothing of it is drawn while any dialog of the journal is open** — the plan form a prep level's «ساخت #plan» opens,
  «ارسال», the calculator (S5) — so it comes back unchanged.
- **One step per screen** (P4), SMB7-B's slide: `--bg-raised` behind a hairline in `--border-strong`, «مرحلهٔ N از 5»,
  the stage's name at `--text-lg` (MARKET_PREP's), its lines at `--text-sm`, numbered choices — key then words, never a
  glyph alone (law 1), the one he gave `aria-pressed` — then the keys line and «بعداً». It holds the focus and answers its
  own keys (`data-own-keys`): 1 / 2 / 3, the arrows by the page's direction, Esc back to the row; a key typed into the
  No-Trade box is the box's, all but Esc. The five minutes are a figure at `--text-xl` in `--text-secondary`: no colour,
  no motion, no sound.
- **Finished**: one quiet line in `--text-faint` at the same end, «✓ آیین پیش‌بازار انجام شد — 10:14 · رد شده: …».
- **Atop «آمار»**: his identity sentence in `--text-primary` (or the one-line invitation in `--text-faint`) and, when on,
  the challenge's one line in `--text-secondary` — the broken days by date, words only.
- Don't: open it by itself, or alert, remind or colour anything about it — it is recorded, never a gate (SMB7); a dialog;
  a step that blocks a save or a send.

### A play, one press (PLAY-1A)
Source: `client/features/plays/PlayChips.tsx`, `client/features/plays/UntaggedToday.tsx`, `client/features/plays/choices.ts`
- **The chips**: a `ChipGroup` — one chip per setup version he still trades (`PLAY-1 v1`, his spelling, Latin), the
  version the card names even if retired, and «Main» — the built-in play (HOUG-1, D-1026) — last; named «پلی». Variant `field` draws the label above, as
  `EntryTypeChips`; `bare` none, where its row says what it is. A refusal is a line under it in `--danger` at `--text-xs`,
  `role="alert"`, in words (law 1).
- **On the `#plan` form** (D-992, D-1026): the one field that blocks that form's save — none pressed, the save and
  Ctrl+Enter say «یک پلی انتخاب کنید — یا «Main»». A prep-born plan opens with the day's play pressed; every other new
  plan with «Main»; only a chip he cleared, or an old blank plan, meets the refusal.
- **Under «روز تمام شد»** (D-993): once he ends the day, a strip row of its own under the sizing row — one line saying how
  many, then a row per trade: time · side · symbol in `--text-secondary`, `--text-xs`, and the `bare` chips. One press
  writes it, «پلی ثبت شد» as a toast, and the row leaves; a failure is a toast and the row stays.
- Don't: a select (two presses where one does); «بدون پلی» for the built-in (it names only "not chosen" since HOUG-1); the
  list in-session or in the «پایان روز» dialog (P4); a colour of its own — it is a reminder, never an alarm.

### «تکمیل داده‌ها» — every card with no play, one press each (PLAYS-1B)
Source: `client/features/completion/CompletionPage.tsx`, `client/features/completion/PlayRows.tsx`, `client/features/completion/CompleteLink.tsx`, `client/features/completion/NoRRows.tsx`, `client/features/completion/TypedRiskBox.tsx`
- **A page of «آمار»** (`#/complete?account=:id&from&to`, D-996) with no sidebar item of its own — «آمار» stays
  `aria-current`. **The way in** is a quiet link «تکمیل داده‌ها» at `--text-xs` beside «انتخاب نشده», on the never-tagged
  row of the per-play table and of the missed plans' table, carrying the page's account and range.
- «آمار»'s two date boxes; «بدون پلی: N مانده» at `--text-base`, medium; one hint line in `--text-secondary`; then the
  rows, oldest first, each a dense block behind a hairline (`--border`, UX rule 9): one line of facts at `--text-sm` in
  `--text-secondary` — the day (Gregorian, then Jalali), the time, the kind's name in `--text-faint`, side, symbol, the
  entry (Latin, tabular, at the instrument's decimals — P1) and what became of it in `--text-primary` (a closed trade's
  net in `Money` with its sign, else its state in words: law 1); the plan's text on one line, clipped, `dir="auto"`; and
  `PlayChips` `bare`.
- One press writes into the blank (a trade takes its blank plan along — his Q1), says «پلی ثبت شد» as a toast and the row
  leaves at once; a failure is a toast and the row stays. Empty: «همهٔ معامله‌ها و پلن‌های این بازه پلی دارند.»
- Don't: a checkbox and a bulk button (his brief: one press per row); a plan's own row beside the trade it rides; a chip
  pressed for him; a colour of its own.
- **The trades with no R** (PLAYS-1C, D-1002), a second section under the first, the same anatomy: «R نامعلوم: N»
  (and «· ریسک بعداً واردشده: n» once one is typed) at `--text-base`, medium; the hint in `--text-secondary`; each closed
  trade of the range with no R from a stop, oldest first — the play rows' facts line, then its net in `Money` and its
  cause in words in `--text-primary` (law 1). **Untyped**: a `Field` «ریسک (USD)» with a `TextInput` (`dir="ltr"`,
  decimal, no autofill) and «ثبت» (`primary`, `sm`; off only while its request runs); the field's note is the live
  «= −1.20R» (P2: the figure says where it comes from — the box), or «مبلغی بیشتر از 0، حداکثر دو رقم اعشار» — the field's
  `error` once a press found no amount. Enter presses it.
  **Pressed**: the deletion strip's look (`UndoDeleteStrip`'s sheet, P5) «ریسک 50.00 USD ثبت شد · N ثانیه» with
  «برگرداندن» its primary and ×, for 15 s; then final. **Typed**: one line at `--text-sm`, «ریسک بعداً وارد شد: 50.00 USD ·
  −1.20R · 14:02». A failed press or undo is an error toast and the text stays; an undo says «ریسک برگردانده شد».
  Empty: «همهٔ معامله‌های بستهٔ این بازه R از استاپ دارند.» Don't: the typed risk on the card (his Q4); a confirm on the
  press (it is undoable); the R preview as a float.

### «تغییر گروهی پلی» — the play of many cards, pasted and previewed (SETUP-BULK-1)
Source: `client/features/play-bulk/BulkPlayPress.tsx`, `client/features/play-bulk/PlayBulkDialog.tsx`, `client/features/play-bulk/PreviewList.tsx`, `client/features/play-bulk/LastChangeLine.tsx`
- **The way in** (D-1190; his Q1's default, PROPOSED): one `Button` `ghost` `sm` at the inline end of «آمار»'s per-play heading — the account
  is the page's, and the split it makes is in sight when the dialog closes.
- A `Dialog` `chat`: the middle scrolls, the `ActionRow` (`dialog`) stays — «بستن», and the one primary, which says the number: «تغییر پلی
  102 کارت». Ctrl+Enter presses it; Esc and × ask first once a letter is typed or a play pressed.
- Top to bottom: the account and **the last change** with «واگرد» (`--text-sm`, `--text-secondary`); `TextArea`, five rows, focused; the codes
  read, as the field's note; what is no code, quiet; the play, as a `ChipGroup`; a hairline; the preview.
- **The preview has no press**: read again 300 ms after the last key. While the next is on its way the last stands, and the primary is off.
- **Every card by its code.** First what he did not paste and comes along, each with what brought it; then what stays, ✖ and its reason in
  words (`--danger`, law 1); then what reads the play already, its codes on one line; last what he pasted, one block per group behind a
  hairline. A row: the day in both calendars, the clock, the kind, the code, side, symbol, «from → to» — `--text-sm`, the code and the new
  play in `--text-primary`. A list with no row is its «(0)» on one quiet line.
- **One line beside the press** says why it is off or what happened: over the limit, the simulator, a retired play, «something changed since
  the preview», no play pressed. A failed change is a toast and the dialog stays, with his text (UX rule 4).
- Done: the dialog closes and a toast says it with «واگرد» for fifteen seconds (P5); the dialog's top line keeps the same undo until the next
  bulk change. Held back, the cards are named in place of the press.
- Don't: a checkbox per row; a press for the preview; a list cut short with «و …»; an undo of anything but the last change; a colour on the
  preview but the refusal's and the ⚠ of a play off the account's list.

### «پنل پلن‌ها» — the open plans' numbers, always on top (PIN-1; compact since PANEL-2)
Source: `client/features/plan-pin/PlanPinButton.tsx`, `client/features/plan-pin/PlanPanel.tsx`, `client/features/plan-pin/rows.ts`, `client/features/plan-pin/pip.ts`, `client/features/plan-pin/panelLines.ts`, `client/features/plan-pin/adoptDocument.ts`, `client/features/journal/JournalToolbar.tsx`, `client/features/plan-lines/PanelLines.tsx`, `client/app/chartLinesSlot.ts`, `client/features/plan-pin/TabbedPanel.tsx`, `client/features/plan-lines/levels/LevelsTab.tsx`, `client/features/plan-lines/levels/LevelList.tsx`, `client/features/plan-lines/indicator/IndicatorTab.tsx`, `client/features/plan-lines/indicator/ItemControl.tsx`
- **The button** (D-1005) is a `ghost` `sm` `Button` «پنل پلن‌ها» in the day view's toolbar, before «حساب‌ها» («محاسبهٔ حجم»
  left the bar with UX-10A item 4, D-1015: the calculator is the sidebar's entry and the `C` key).
  - It is `aria-pressed` while the window is open, and pressing it again closes the window.
  - It is drawn only where the browser has Document Picture-in-Picture, never in a framed page, and not in a window
    narrower than 47.5rem: measured, that is where the bar can hold it with its reload, theme and language on screen
    (WRAP-1 item 5) — the theme and the language leave the bar at the same width (D-1182).
  - Leaving the day view closes the window (his Q2).
- **The window** is the browser's own always-on-top one. It is the journal's look: its stylesheets and `<html>`'s theme,
  direction and language are copied at open, so it uses tokens only and every theme.
  - **Its size is asked at each open from the open plans' count** (PANEL-2, D-1132; his ruling of 2026-11-30: it fits its
    content with the switches put away): 320 px wide, as tall as one to four compact plans (`panelSizeOf`). The page cannot
    fit it later — the API resizes only under a press of his, and the press that opens it is spent opening it. Chrome may
    give it the size and place he left it at, its own memory, kept (the place beside MetaTrader).
  - **A column the window's height**: the head stays, the plans scroll under it — four in one view, a fifth scrolls.
- **The panel**:
  - **The head**: «پلن‌های باز · account» at `--text-base`, medium; at its end, only where the page provides the
    `chart-lines` slot, **one chart icon** (`IconButton` `chart`, `size="mark"`), named «خط‌های روی چارت», its hint the
    state — `aria-pressed` while every plan's line switches show (his Q2 = A). Put away by default; this browser
    remembers his last choice (`hamrah.panelLines`, one key, storage that throws reads put away).
  - **One block per open plan, two lines, no boxes**, behind a `--border` hairline (his Q1 = A; UX rule 9):
    - line 1 at `--text-xs` in `--text-secondary`: `13:19 · فروش · XAUUSD · 0.20` — when (its short day before it when not of
      today), side, symbol, **the lots, a press** in the primary ink (· «در متاتریدر» on a plan MetaTrader holds);
    - line 2: **the pair** of the folded #plan (§4 «A folded plan's prices») — «E 3358.42  SL 3352.10  TP 3371.30», the marks
      in `--text-faint`, each figure in its `--price-*` ink at `--weight-medium`, `--text-sm`, tabular, one `<bdi dir="ltr"
      role="group">` named by the plan's name and play (no longer drawn); a price the plan lacks is left out, never «—»;
    - an approximate plan: line 2 is its sentence, and it offers nothing — its lots included;
    - **a two-target plan is two blocks, one per half** (PLAN-PARTS-2, D-1246): «نیمهٔ اول» / «نیمهٔ دوم» before the half's own
      lots, its own target, the same entry and stop — never the total with the first target. Its chart switches stand once, under
      the second; the window's height counts two;
    - **under them, while shown, its lines on the chart** (UX-11 item 3, D-1067) — the `chart-lines` module's row through
      its slot (`client/features/plan-lines/PanelLines.tsx`): «چارت», then a switch for the entry, the stop and the target,
      four columns LTR, each named in words, `aria-pressed` while that line is drawn (a `--bg-raised` fill and the primary
      ink; both states on the control's 3:1 edge), «—» for a line with no price — a prep plan's ≈ entry and stop are
      switches. A press is the whole set; nothing left drawn is the plan off the chart (the card's icon then reads off).
      All three disabled while the write is out; a failure is its own `role="alert"` line under the row.
  - **A figure is a press with no box**: the line's type, the hover ground (`--bg-hover`) under the pointer, the one focus
    ring; exactly what it copies, Latin (P1). Every press keeps **its sign's place** after its figure — the pair's
    `--space-3` gap — so nothing moves: empty at rest, the pack's tick for 1.5 s after a copy (`role="status"` «کپی شد» for
    a screen reader), the bang in `--danger` for 5 s after a refused one, with the number selected and the approved
    sentence in a `role="alert"` line under the list. That is the panel's own channel: the toast host is the journal,
    hidden behind MetaTrader (D-1006).
- **Its tabs** (CHART-1, the plan's §2.4; D-1133), where the `chart-lines` module's slot gives them (`panelTabs`): the
  shelf's `Tabs` between the head and the plans — «پلن‌ها» (the plans above, unchanged, and the only tab with the head's
  chart icon) · «سطوح» (· «اندیکاتور», commit 10). It opens on «پلن‌ها». **A tab's press asks the window for its tab's
  size** — the plans their own height (`tabSizeOf`), the others 320 × 560 (room for the box and four rows; measured by his
  gate) — the one moment the API allows it; refused, the tab scrolls inside. With no tabs given the panel is exactly as above.
- **«سطوح»** — his levels for the chart: a `Field` «سطوح — بنویسید یا بچسبانید…» over a `TextArea` of four rows
  (`dir="auto"`), its `note` the keys; **a paste reads at once**, Enter or Ctrl+Enter reads what is typed, Shift+Enter is a
  new line. Every level read is written in one press; **the box then keeps only the lines not read** — a heading too —
  each listed under it as he wrote it, a ✖ in `--danger` and its reason in words. A write that did not arrive puts his
  whole text back with «سطوح ذخیره نشد — هنوز در کادر هست.» (`role="alert"`). Then the head line at `--text-xs`: «روی
  چارت (N)» · «کشیده‌شده n از t · … پیش» (the freshest chart's report) · «برداشتن همه» (a ghost `sm` with the bin) — or,
  with no chart answering, «HamrahPrep … دیده نمی‌شود (آخرین بار HH:MM)…». One row a level, a hairline above it: the
  price LTR and tabular (a zone «lo–hi»), his meaning on one line (the whole in its title), its kind (the shelf's native
  `Select`: a Radix menu would open in the journal), «بعد از امروز بماند» (`IconButton` `bookmark`, `aria-pressed`) on
  today's levels — an earlier day's kept level says «ماندگار» and is no press — and «برداشتن {p}» (`IconButton`
  `delete`). The list scrolls; the box stays. Every removal shows «N سطح برداشته شد · واگرد» for 15 s (`role="status"`) —
  here, for the journal's toasts are behind MetaTrader. No colour swatch: a level's colour is the indicator's (C14).
- **«اندیکاتور»** (D-1134) — every switch «Hamrah Prep» declares in its status file, set from here: first «روی چارت‌ها»,
  one line a chart («XAUUSD M5 · 1.03 · 2 s پیش»; «… است جواب نمی‌دهد» past 15 s; «برداشته شد HH:MM»), or with none the
  sentence that 1.03 has not run yet (nothing breaks, C17). Then one row a declared item, in its order, in two groups by
  its type — «روی چارت» (a flag a native checkbox, the distance the shelf's `StepperInput` within the item's own least,
  most and step, a choice the native `Select`) and «رنگ‌ها» (the native colour well in a `--border-control` ring) — its name
  the locale's for an item it knows, else the indicator's own English label; «طبق ورودی اندیکاتور» in `--text-faint` under
  a value still the input's. A change saves the whole set at once; «برگشت به ورودی‌های اندیکاتور» (a ghost `sm`) clears
  it; a save that did not arrive says row 29's words (`role="alert"`). **Only display settings**: the indicator declares
  no computation input (`OrEnd`, `BrokerDayEnd` never), so none is ever offered. Read on open, ~1.5 s after a save and
  every 5 s while shown; the whole tab scrolls inside its panel.
- **The lines, each said in words**:
  - no open plan → «پلن بازی نیست.»;
  - a plan with approximate figures only → its line, and nothing to copy;
  - a read that failed → its line, and **no number at all**.
- **Don't**:
  - money of any kind (balance, P&L, risk);
  - a send, an edit or any write but the chart's (D-1067 amends D-1005's "no write" to "the chart lines only"; CHART-1
    adds his levels);
  - a toast for its copy;
  - a read or a timer of its own for the plans (they are the page's two reads) — «سطوح» reads its levels on open, after
    its writes and on the day's bus, and the indicator's status on open, ~1.5 s after a write and every 5 s while it is
    the tab shown (D-1133), no read at any other time;
  - a menu or a portal of the app's (they would open in the journal);
  - the window resized by the page but at its open and at a tab's press (D-1132, D-1133).

### «شرط‌های لغو» — when a sent order is cancelled (UX-10C)
Source: `client/features/plan-executor/CancelConditions.tsx`, `client/features/plan-executor/conditions.ts`, `client/features/plan-executor/conditionText.ts`, `client/features/plan-executor/ExecutorLine.tsx`
- **In the send dialog**, under the numbers, behind a `--border` hairline; the heading at `--text-sm`, semibold.
  - **The time, always**: `Field` «لغو در» with a `StepperInput` (whole minutes, steps of 5 from 5, `dir="ltr"`) — or,
    by the `ChipGroup` beside it («دقیقه از حالا» | «ساعت بروکر»), a `TextInput` HH:MM on the broker's clock. Untouched,
    the box shows today's rule's minutes and the server is asked nothing: «ارسال» stays one press (S1, S2).
  - **The price, optional**: `Field` «لغو اگر Bid برسد به» with its `note` that MetaTrader must stay open; a `TextInput`
    `dir="ltr"`. Not drawn in the simulator. A typo is its box's own `error`, never a refusal row.
  - **«روی چارت»** (CHART-1 commit 11, D-1135; PLAN-CANCEL-1B items 1–4): under the price box while it holds a level, one
    native checkbox and its words — the order's level drawn on his chart (C, crimson, dotted); and, while the plan has an
    invalidation, a read-only row «ابطال بعد از پر شدن: {l} — سفارش آن را ندارد» with its own «روی چارت» (I). Unticked unless
    stored on (a resend opens on them); none in the simulator. Written only by a send the server accepts, inside its own
    transaction; nothing offered — nothing asked.
  - **The rows** are `GateLine`s (`data-send-condition`), judged on the server: the time, the price, and how the time is
    kept (a line in words, no glyph — the broker's own, the EA's with the day's end behind it, the EA's alone, unknown).
  - **The time is his up to the broker day's end − 15** (UX-11A2 item 6, D-1034): 60 minutes is the default, never a cap;
    past the day's end is the time row's ✖. Under the rows, **a ⚠ `GateLine` (`mark="warn"`, `data-send-warning`) for
    what the order's life runs into** — a high-impact news window (its times on the broker's clock, its releases named)
    or past his allowed hours (his clock). A warning, never a refusal: «ارسال» stays open; no calendar, no line.
- **On the plan card**, under the status line while the order may be in MetaTrader: how its time is kept, one quiet
  line; ✖ «قیمت لغو زیر نظر نیست …» (`role="status"`) while its level has no EA of 1.02 or later running.
- **Opened on the plan's own conditions** (PLAN-CANCEL-1A, his ruling of 13:43; D-1046): «ساعت انقضا» in the «ساعت بروکر»
  box, the structural cancel in the price box (not in the simulator); each box still holding the plan's value carries
  «از پلن» as its `note` (P2 — before the price box's own note). He may change or clear either; nothing is written back to
  the plan. A plan time already past, or past the day's end, is the time row's ✖ and «ارسال» stays shut.
- **Don't**: a time past the broker day's end; a ⚠ that refuses; a live order's condition changed in place (one press
  cancels it and sends the plan again — §4 «سفارش پلن»); «Bid ≥ X» mirrored — it is one left-to-right run in a Farsi line;
  a plan's value replaced silently by today's rule.

### «لغو ساختاری» — a plan's structural cancel, on the form and the card (PLAN-CANCEL-1A)
Source: `client/features/plan-cancel/CancelBox.tsx`, `client/features/plan-cancel/CancelLine.tsx`, `client/features/plan-cancel/box.ts`, `client/features/plan-cancel/line.ts`
- **On the plan form** (D-1043): one native `<details>`, closed by default, after the size group and before «پلی» (S3:
  Tab still runs entry → stop → target → size), behind a `--border` hairline at `--radius`. Its `<summary>`: «لغو ساختاری
  (اختیاری)» at `--text-sm`, medium, and — when it holds a value — one line at `--text-xs` in `--text-secondary` naming
  only what it holds: «لمس 3560.00 · تا 13:00 · ابطال: بسته‌شدن M5 بالای 3591.50». It opens by itself when a part refuses
  the save; each refusal is its box's own `error`. Open: the level (`PriceField`), «چرا» (`TextInput`, one line,
  `dir="auto"`), «ساعت انقضا» (`TextInput` HH:MM, `dir="ltr"`, its (i) saying it is the broker's clock); then «ابطال بعد از
  پر شدن» — its two kinds as a `ChipGroup` in §100's words and its level, «از ساختار» or «دستی» under it (P2). A level
  typed with no kind presses «بسته‌شدن M5».
- **On the card** (D-1046): under the position summary, one line at `--text-xs` in `--text-secondary` — «لغو ساختاری: لمس
  3560.00 · تا 13:00 بروکر» — and his «چرا» under it in `--text-faint`; kept after a fill. **Under the order's line**: a
  live order lacking a value edited on the plan after the send — «سفارش زنده این شرط پلن را ندارد: …» and a ghost `sm`
  «تغییر شرط‌های لغو» (§4 «سفارش پلن»'s dialog, opened on the plan's values); an open plan whose cancel was touched once —
  «یک بار لمس شده — دیگر زیر نظر نیست». The touch itself is a `ConditionLines` line; the closure is `ClosureLine`'s.
- Don't: a colour, a glyph or motion of its own (a plan's line, read by scanning — law 1, S5); the box open by default;
  a second editor of the invalidation (the form's «قواعد اجرا» leaves it to the box); a send on an edit.

### An emoji box (UX-11 item 21)
Source: `client/features/tags/settings/EmojiField.tsx`, `client/features/tags/settings/emojiGrid.ts`
- Settings → «برچسب‌ها»' «ایموجی (اختیاری)», in the add row and the pencil's edit row: a press on the field or the focus
  arriving opens a box **in place** under it (never portalled, never a modal) — `--bg-raised` behind a `--border-strong`
  hairline, as a menu sits, laid against the field's end when its start would leave the window. A search on top (English
  names only, its placeholder says so), «بدون ایموجی» (a ghost `sm`, empties the field), the grid under them — each emoji
  a press named by its English name, one tab stop, the arrows by the page's direction, its own scroll inside 12rem.
- A press fills the field, closes the box and hands the focus back (without opening it again). Esc and a press outside
  close it and change nothing (`useDismiss`); its Esc never reaches the edit row's own. Enter in the search takes the
  first match, never the tag form's save. Typing into the field closes it and still works.
- About 150 emoji with English names in `emoji.json`, read the first time a box opens (its own chunk) — no package, no
  request outside the journal, the system's emoji font (his answer 4, D-1071).
- Don't: a Radix menu (its typeahead and hover-focus fight a search field); a fetched emoji set; an image set.

### The pictures of a card being written — the strip
Source: `client/features/cards/images/ImageStrip.tsx`, `client/features/cards/images/useShotDrag.ts`, `client/features/cards/images/ImageDropZone.tsx`
- A row of thumbnails, each wearing its number at its top-start corner («عکس N», `--text-faint` on `--scrim`; UX-12 item 5) and, pointed at or
  focused, its ← → and ✕. The focus stays on the control that moved it (D-128).
- **A thumbnail is dragged onto another's place** (item 6, D-1114): `grab` over it, the place it would take outlined in a dashed
  `--border-control`; the arrows' own move, written at Save. The zone around it lights for a file alone. The arrows stay the
  keyboard's and the touch's way.
- A reorder that gives a stored picture another number, under a text that names one, says so in one `--text-sm` line under the strip.
- Don't: a handle, a tooltip or a package for the drag; a reorder written before Save.

### «منتظر عکس» — the image box armed for the next picture (SHOT-1 part B)
Source: `client/features/cards/images/WaitForImage.tsx`, `client/features/cards/images/useWaitForImage.ts`, `client/features/cards/images/waitForImage.ts`
- In every card form's image box, beside «چسباندن تصویر» and only where it is drawn (a clipboard the page may read): a
  `ghost` `sm` press with the pack's `hourglass`, `aria-pressed`. Pressed, it reads the clipboard once — the browser's one
  question, «چسباندن تصویر»'s — and arms: **a `secondary`** (a fill as well as the state) and one status line under the
  buttons in `--text-faint` at `--text-xs`, «منتظر عکس — هر جا تصویری کپی کنید؛ …» (D-1082).
- Armed, the window's focus coming back (or the page shown again) reads it once; **a picture that is not the one there at
  the press** goes down the paste's own path (the same strip, size rule and refusals) and the box is off — one per arming.
  The same picture, or none, keeps it armed. A refusal at the press is «دسترسی به کلیپ‌بورد داده نشد» and arms nothing.
- A second press, **Esc anywhere in the card** (taken, so the card stays open — not a menu's, a list box's or a dialog's
  above), a Ctrl+V of his own, or leaving the card, disarms it. **Off, nothing listens and nothing is read.**
- Don't: a read while off; an alert or a sound when it lands (the strip shows it); a timer of its own.

### «از پنجره» — one frame of a window, cropped in the box (SHOT-1 part A)
Source: `client/features/cards/images/WindowShot.tsx`, `client/features/cards/images/CropFrame.tsx`, `client/features/cards/images/windowShot.ts`, `client/features/cards/images/frame.ts`
- In every card form's image box, after «منتظر عکس»: a `secondary` `sm` press with the pack's `mousePointerClick`, its
  limits in the shelf's `Tooltip` (the browser asks which window on every press; a minimised window gives no picture).
  Drawn only on a secure, top-level page with the Screen Capture API — never in the simulator's frame, never over plain
  http (D-1083).
- A press disarms «منتظر عکس» (the chooser takes the focus, and its return must not read the clipboard), then opens the
  browser's own chooser; the chosen window is not brought to the front (Conditional Focus, where the browser has it); the
  journal takes **one frame** and stops every track at once — a frame, a failure, or no frame in 3 s. A chooser closed with no window, or a window that gave no picture, is the box's one notice line.
- The frame shows **in the box, under its head — never a modal (P4)**: scaled down to the box (never up, its ratio kept,
  at most half the window's height), left to right on either page; a drag draws a 2-px dashed selection in
  `--focus-ring`; one hint line in `--text-faint` at `--text-xs`; **no buttons**. It takes the focus. **Enter keeps** the
  selection — no drag, or one under 8 px on a side: the whole frame — at the frame's own pixels, as a PNG, down the
  paste's own path; **Esc drops it**, taken so the card stays open. Either way the focus goes back to the press.
- Don't: a stream kept past the press; anything recorded but the one frame; a modal or a button in the crop; a frame
  saved that he did not keep.
- **The box's four presses keep one row while the box can hold them; the hint's words wrap first** (D-1086, the BATCH
  2 gate): the hint takes what the presses leave, never under 8rem. A press on a second row is a row the #note
  editor's text pays for at a 600-px window.

---

### «جست‌وجو» — one search for the journal (SEARCH-1)
Source: `client/features/search/SearchPage.tsx`, `client/features/search/ResultGroups.tsx`, `client/features/search/ResultRow.tsx`, `client/features/search/SearchButton.tsx`
- SEARCH-1 (D-1174, D-1175, D-1177): **a page, not a pop-up** — `#/search?account=…&q=…`, reached by the magnifier first
  in the top bar's end slot (a ghost `Button`, the `search` icon at the bar's size; its tooltip «جست‌وجو» over «Ctrl+K»)
  and by Ctrl+K anywhere but in an open dialog — by the key's place (`code`), so his Farsi layout opens it too (D-918
  amended for this one chord). No rail item (`sectionOf` → none). The bar: «جست‌وجو · {account}» and the back step.
- **One field** (`TextInput type="search"`, `dir="auto"`), focused and selected on arrival, and on Ctrl+K pressed on the
  page; under it one faint line of the keys. The address follows the field 250 ms after the last key, replaced — Back
  leaves the page, never one letter at a time; Enter reads at once, or opens the first row once the answer is for these
  words. Under two letters one line says so; nothing is read.
- **The answer**: one status line «N نتیجه» (every group's total, not the 30 drawn); then the card kinds in the registry's
  order, each by its own name, then lessons, day reviews, the waiting list, plays — each a `<section>` headed «name ·
  total», and past 30 one faint line under it, «the first 30 of N — add a word». Nothing found: one line naming his words
  and what to try next (UX rule 8). A failed read: inline, `role="alert"`.
- **The row is two lines** (his ruling, row A): a quiet meta line — the day (Gregorian, then Jalali; under the
  simulator's veil the played day's word, never a date), the time, the ref, the symbol, his tags as «#tag», the state in
  words when it is not the plain one — each figure in `<bdi dir="ltr">`, each isolate inside a plain `<span>`, so the
  line's «·» (that span's `::before`) stands between two parts in Farsi too (UX-14, D-1201); then the snippet (≤ 160 units, one line, cut
  with «…»), each match a `<mark>`: `--text-primary`, semi-bold, underlined, no fill — a word set apart, never a hue
  (law 1). The whole row is one link to where it lands (`landingOf`); the list is one Tab stop, ↑/↓ walk every group, ↑
  on the first row returns to the field.
- **Where a row lands** (D-1178): a card — its day, the card unfolded, centred and flashed once (the feed's own go-to and
  ring, a day filter hiding it cleared first); a lesson — «درس‌ها», its row centred and flashed by the same flash; the
  address then drops `card=` / `lesson=` (replaced: Back and a reload do not flash again). A card no longer on its day:
  one toast, «آن کارت دیگر در این روز نیست», and his filter left as it was; a lesson the library no longer holds, the same,
  «آن درس دیگر در فهرست نیست» (UX-14 item 4, D-1200; `landingOn`, pure).
- Esc goes back (the in-app back step; with no history, the journal). Never money: the answer carries no figure the
  journal computes (D13).
- Don't: a second matching rule or fold in the page (the server's `matchItem` decides); a pop-up over the page; a date
  drawn under the veil; a row's address built anywhere but `landingOf`.

## 5. Specified, not built

When one is built, its entry moves to §3 (or §4) in the same diff; the doc test is red until it does. Nothing is
specified and unbuilt today — DS-1's two (the Toast, the Settings category page) were built by UX-6B.

---

## 6. Page patterns

- **Day view**: toolbar → month header → «وضعیت روز» accordion (§4) → day tabs (each cell its weekday — one letter in
  Farsi, two in English — and its date, Gregorian + Jalali, in its tooltip and accessible name; a slightly wider gap
  before each Monday but one that begins a row; today's rule — UX-14 item 1, D-1198) →
  the day's top, only while a card is tacked (§4 «A tacked card») → cards in `CardShell` rows, single column ≤ `--column-max`, each card followed by the cards drawn under it (§4 «Nested
  cards»; a #live under its trade, «پیش‌نویس» until he touches it) — folded when the day opens, or one row each when
  «فشرده» was his last choice, the one density this browser remembers (`hamrah.dayDensity`, UX-11 item 15, D-1064; the
  day bar's group of three, §3 «IconButton»; the bar one row at 1280, «حذف همه» at the day's foot above its bin, D-1080); a click on a card reads it (§4 «Read screen»), its
  marks shown in the row; on today's tab «آیین پیش‌بازار»'s line at the date row's far end (§4 «Pre-market routine», D-1081) and the mentor's tips of its
  moments under its controls (§4 «Tip»); side column
  beside it when it fits — and each of the three columns hideable by his press, the others taking the whole width (§4 «The
  day page's three columns», COL-HIDE-1); panels from sticky bars via `BelowBar`; the toolbar's «پنل پلن‌ها», where the browser has
  Document Picture-in-Picture, opens the open plans' numbers in an always-on-top window (§4, PIN-1). Under the cards, on a
  day holding a #trade, «آمار»'s one trade table over that day, in a native `<details>` closed by default and read only
  when opened (UX-10B, D-1018): twelve columns scrolling inside their own frame, each row one line; net, swap and
  commission «••••» on a row whose later of filing and close day is veiled, its R and prices left in view. Beside the 09:30
  proposal, on a day that takes a call, «بررسی دوبارهٔ ساختار» as the `sync` icon at the ★'s own size; its answer is a row of
  its own only after the press, so the header keeps its height until he asks (UX-10B, D-1019). **«ساختار روز» is one
  row per symbol of the day** (DAY-SYMBOLS-1, D-1218, D-1219): a day naming one symbol draws its one row — exactly as
  before, with no symbol cell, on an account with one instrument; with its symbol's cell on an account that defines more
  (D-1250); a day naming more stacks a row for each in one grid whose columns they share (`subgrid`),
  so the choices align to the pixel — the label on the first row only, the symbol in its own cell after it (`--text-xs`,
  `--text-secondary`, Latin, `ltr`), and the proposal, its «پذیرفتن» and the re-check on the proposal's symbol's row
  only. «تاریخچهٔ ساختار» then starts each line with its symbol («همهٔ نمادها» for a call from before the symbols), and
  the folded «وضعیت روز» says each symbol's call: «XAUUSD صعودی · US500 —». No new token.
- **Settings**: the category page of §4 — `#/settings/<category>`; the account editor, the simulator's settings and
  the backups live there too (UX-6B, D-820). The toolbar keeps theme and language as well (D-821): **the theme is a
  menu of the three** since THEME-1 (his ruling, D-1023) — the ghost icon button drawing the theme in force (moon, sun,
  two candles), named «ظاهر», opening a Radix menu of «تیره» «روشن» «طلوع» with the one in force ticked; one press opens,
  one picks. «ژورنال»'s radios are the same three.
- **Stats page (STATS-1)**: the equity-over-time chart is the flagship. **Charts are LTR in both locales**, Latin
  digits, axes labelled with units (`R`, `%`, `USD`), **n on every cell or tile**, below the minimum n a muted «نمونه کم»
  with no value — **except an expectancy** (STATS-1C, the owner's A1 and Q2, D-986): never a bare mean, it stays with its
  95 % interval, n, «R نامعلوم: n», and below 20 trades a muted «نمونه کم است» beside it; no dual y-axes, no pies; a
  chart's title is the question it answers; charts consume analytics reads (ANALYTICS-1) and compute nothing. Chart internals are on the CSS lint allowlist (`charts/` path). **Chart colours
  are the five `--chart-*` tokens of §2.1** (STATS-1A, D-900; §8 Q8): no new hue — three lines are the text's own
  neutrals, the limits are the caution's rust — each line also told apart by its dash and named in a legend in words
  (law 1); `tokens.test.ts` holds each at 3:1 on the page and the surface. A hand-drawn SVG, no chart library; a
  value not known breaks a line rather than being guessed — **R31 trailing has no line at all** (D-990): the legend names
  it in words with no swatch, the KPI tile's own sentence. **A y label is drawn once** (D-1000): one tick rule for every
  chart (`distinctTicks`) — a repeated value, or a line within 12 px of one already labelled, is left out — and a flat
  range is one level across the plot's middle, labelled once. **A chart that can be read in money or R opens in money** (his
  Q1): a `ChipGroup` of the account's currency and the symbol R above it (cleared is money; remembered per browser), and every
  labelled figure it carries — a legend's latest value — is money then R whatever the axis shows (R5). **Behind the
  balance's veil the page draws no money** but the trade table's rows of past days (STATS-HIDE-1, D-1150): each money figure
  «••••» with its R beside it, the two charts with an R drawn in R with both chips held (disabled — no word added), the
  curve's axis «••••» and no currency, its shape kept, the cap tiles' sums «••••» and their % kept — one answer for the page,
  the balance's own (`StatsMoneyScope`), so a tile, an axis and a legend never disagree. **«آمار»'s own eye** (STATS-EYE-1,
  D-1156; `day-rules/PageEye.tsx`): ONE eye — the header's, its words — beside the period's two dates, for every block; it
  hides the page's money whatever the balance's rule says (this browser remembers it, `hamrah.statsMoney`) and shows no more
  than the rule allows: a balance the rule hides is lifted by the header's own look, counted once, and a hide never ends that
  look; no eye while its account's rules are on their way or are another account's. R and % stay; the exports carry the
  money whatever the eye says. **A chart says the column under
  the pointer** (UX-13 item 5, D-1154; `charts/ChartPointer.tsx`, on the three charts): the frame one Tab stop
  named by its question and how to read it, ← → a column (left to right in both languages), Esc and leaving hide it; a
  hairline and a ring on each line there, a box beside it in the page's direction, never outside the frame — the date
  (Gregorian and Jalali), each line's value by its legend's word in the unit shown, from the point's own integers; the
  same words read aloud. **While the money is veiled the box says no money**: R whatever the switch, «نامعلوم» where the R is
  not known, «••••» where a figure has none (`charts/pointer.ts`, its unit test). **Bars and a line
  share one axis** when they are one measure (the daily P&L and its running total, STATS-1C B2): bars in `--chart-equity`
  growing from zero, their sign told by their side of it, the line `--chart-balance` — never a profit or loss tint.
  **The expectancy tile's second line** (PLAYS-1C, D-1003): trades whose risk he typed afterwards, kept apart under a
  hairline in `--border` — «ریسک بعداً واردشده:» in `--text-secondary` at `--text-xs`, then the tile's own figure over
  them alone; beside «R نامعلوم», the quiet link «تکمیل داده‌ها». Never one figure of the two.
  **A part-to-whole is one segmented bar, never a pie** (B3, his Q3): blocks in a fixed order as wide as their share,
  2-px gaps, a count on a block wide enough, and a legend in words with each n and share. The quiet tones sit at one
  lightness (a categorical check fails them, worst neighbours ΔE 4.1), so the blocks **alternate `--chart-balance` and
  `--chart-equity` by position** (every neighbour ΔE ≥ 23 in dark and light) with the count in `--bg-page` (≥ 5.3:1) — since
  THEME-1 through the bar's own pair `--chart-block-a` / `-b`, so a theme whose curve takes a hue («طلوع»'s green) still
  sets two lightnesses side by side; `tokens.test.ts` holds ≥ 1.5:1 between them and 4.5:1 for the count, every theme.
  **A use of a cap is a meter** (B1): the track `--chart-grid`, its end the limits' rust `--chart-limit`, the fill
  `--chart-equity`, LTR, `aria-hidden` — its words carry the figure. The page's order is one list
  (`stats/sections.ts`): STATS-1C's KPI row first (his B1, «a top KPI row», D-987), «اجرای پلن» (Toma A), the outcome
  split, the rolling expectancy (the last 20 trades solid `--chart-balance`, the last 50 dashed `--chart-equity`) and
  the per-play table (D-986; by name since PLAY-1A, each version on an indented, quieter row under it — D-991) — with, only
  when a trade's play was named after its close, a second table of those trades under it in the same block: an `h3` in
  `.subheading`, one `.quiet` line saying why they are apart, the same columns and no version row (SETUP-BULK-1, D-1188;
  the trade table says it beside the play in the same quiet tone, never in a colour of its own) —
  Jeff's 2×2, the skill tiles, the curve, the daily P&L, «چه چیزی کار می‌کند»,
  «پیش‌بینی بریک‌اوت», «ضبط حرکت», then «چه چیزی هزینه داشت» (G-RES), the small samples, the missed setups (with, since
  PLAY-1A, their per-play table — hypothetical, R only, captioned so, its own rows — D-994), the trade
  table (B4, in a native `<details>`; wider than the page, it scrolls inside its own frame — every block is one column
  of `minmax(0, 1fr)`, never as wide as its widest table, UX-14, D-1202), «مکانیکی در برابر من», speed, and the exports (STATS-1B filled its six places
  where part 1 held them, D-905). **The 2×2** is a table — labels and his two
  captions only, each cell's trades behind a native `<details>`. **A skill tile** is its name, its 0–100 score (or
  «نمونه کم») and n, on `--bg-surface` with a hairline; «کمترین» is the word AND the strong hairline, never the edge alone.
  Help text beside a legend word is the shelf's `InfoHint` (§108's hollow point, D-904).
- **Lessons page (MENTOR-1A)**: toolbar («درس‌ها», «درس جدید», «وارد کردن…»; the two presses on a row of their own at
  47.5rem and under, §3 «Toolbar», D-1199) → the filters → the rows, in one column
  ≤ `--column-max`; empty, one line of what to do next and «درس‌های پیشنهادی (38)» (§4 «Lesson library»).
- **Search page (SEARCH-1, D-1177)**: toolbar («جست‌وجو · account», the back step) → the field and its faint keys line → the
  count → the groups, in one column ≤ `--column-max`; each row two lines and one link (§4 «جست‌وجو»). No rail item; the
  magnifier and Ctrl+K reach it from every page.
- **Simulator**: every SIM view wears the `--practice` band and transport bar; the journal never does — the hue says
  "this is not the real journal", the words say it too.
- **«متاتریدر» (TERM-1, D-833)**: titled «آیا همه‌چیز وصل است؟». The status checklist of §4 first — account ↔
  terminal (login, server, currency; a mismatch names the other account), Algo Trading, the recorder's heartbeat, the
  executor's heartbeat and token, one row per symbol, the open positions and pendings — then the detail the rows point
  at: the terminal's account and its tables, «ثبت مشخصات», each specification. `#/terminal?account=<id>&row=instruments`
  opens it for an account, on its instrument row. **Instrument specifications are per ACCOUNT, not global** (0027,
  D-481, D-833): a new login defines nothing until its symbols are confirmed — by another login of the same broker
  server, or by its own first proving trade, usually with no press (D-831). The page records nothing else.

---

## 7. Accessibility bar and the visual matrix

- Contrast: `contrast.test.ts` — every ink × every ground (6 grounds), every theme, ≥ 4.5:1 except one pair held at 3:1 by the owner's ruling (dark faint on `--bg-raised-hover`, §8 Q10–Q11);
  `tokens.test.ts` — controls' edges, tags, star, focus ring, today mark at 3:1; quiet tones' saturation.
- Keyboard: every control reachable; one focus ring; Esc closes modals and tooltips; the shortcuts of CLAUDE.md UX rule 2.
- Every icon-only control has an accessible name and a tooltip (`IconButton`, `InfoHint`, `SideBox`).
- `prefers-reduced-motion` zeroes `--motion*`; the skeleton holds still.
- **The matrix** {fa-RTL, en-LTR} × {dark, light, «طلوع»} is the target. Today Playwright runs every spec twice — `e2e`
  (English, LTR) and `e2e-rtl` (English text in an RTL document, D-153, checked by `rtl.setup.ts`) — with the theme
  pinned dark; `theme.spec.ts` emulates light where light is its subject, and `language-toggle`/`bidi` cover Farsi
  text. Geometry specs (`card-actions-geometry`, `card-header-chip`, `day-header-rows`, `ux6a`, …) hold layout in both
  directions; a theme changes no geometry, so they do not loop over «طلوع» — `theme.spec.ts` chooses it from the menu and
  checks it is painted its own ground. There is **no screenshot suite in the gate and no greyscale pass** — §8 Q12; OPT-0's
  visual baseline (outside the gate) takes «طلوع»'s four routes at 1280 in both languages.

---

## 8. Rulings on the drift between code and v0 (owner, 2026-10-29)

DS-1 found these twelve; the owner ruled on each (recorded by UX-6B, no token changed by that session). A row that
says DS-2 or VERIFY-3 is decided and queued there; it becomes code — `tokens.css` and its test in the same diff — in
that session.

| # | Topic | Rule | Lands |
|---|---|---|---|
| Q1 | Type scale | **The code is the fact**: 11 · 13 · 15 · 19 · 24 · 30 (§2.2). v0's scale is history. | closed |
| Q2 | Weights | **The code is the fact**: three — 400 · 500 · 600. | closed |
| Q3 | Fonts | **The code is the fact**: Vazirmatn for both scripts, one leading (1.5 body). | closed |
| Q4 | Radii | **The code is the fact**: `--radius-sm` 2 px, `--radius` 4 px. | closed |
| Q5 | `--radius-md` | Defined, as **the card radius**; `day-review/DayReview.module.css:91` then renders as meant. | done (DS-2) |
| Q6–Q7 | Spacing | Add **`--space-hairline: 2px`** and point the ~20 two-pixel gaps and paddings at it. **The 4-px scale stays law for everything else.** | done (DS-2) |
| Q8 | v0-only tokens | Not part of this system and removed from this document. **Chart colours arrive with STATS-1**, under §6. | done (UX-6B) |
| Q9 | Light backdrop | **A lighter backdrop in the light theme** (a paper dim, not the ink one): `--paper-900` at 32% (owner, 2026-10-30). | done (DS-2) |
| Q10–Q11 | Contrast shortfalls | The smallest lightness moves that clear 4.5:1, both themes (D-824). **One pair at 3:1** (owner, 2026-10-30): dark `--text-faint` on `--bg-raised-hover` — 4.5 there would make faint the same as secondary, and nothing draws faint on that ground. `contrast.test.ts` holds the rest at 4.5 and that pair at 3. | done (DS-2) |
| Q12 | Visual tests | Screenshot, greyscale and axe suites belong to **VERIFY-3**, once the gate is cheaper; geometry specs hold layout until then. | VERIFY-3 |

A rule here changes only with an edit to this table in the same diff as the code it governs.

---

## 9. Speed and precision (owner, 2026-10-30; UX-7 item 6, D-849)

**Binding**: the acceptance rules every UI session inherits; a brief cites them by id. Cited as "DS S3" wherever the
executor's send rows S1–S6 (D-765) could be meant. Each: the rule · do / don't · how it is held.

**S1 · Zero typed numbers on the main path.** Every field with a data default is prefilled; typing is an override.
Do: the plan built from a scenario (PLAN-3). Don't: an empty price box the journal could have filled. Held: the
idea→send e2e types no figure (`sim.spec.ts`).

**S2 · One click per human decision.** A click more needs a D-row naming the decision it adds. Do: «ساخت #plan» →
Ctrl+Enter → «ارسال». Don't: a confirm that confirms nothing. Held: the e2e's press count is a constant.

**S3 · Keyboard first.** Ctrl+Enter saves or sends, Esc closes, Tab runs in decision order, a numeric stepper steps by
the symbol's tick. In a card's dialog Ctrl+Enter saves wherever the focus is — in a field, on the form's ground, on the
dialog's title — never from under a dialog stacked over it (UX-12 item 1, D-1091). Don't: a focusable thing between two
prices; a chord that works only while the caret is in a field. Held: the full keyboard path in a spec;
`keymap.test.ts`'s `chordSaves`.

**S4 · No reload and no silent wait.** Every write re-reads (§4 «Refetch after a write»), every press says what it did
(a toast), every MetaTrader read shows its skeleton. Don't: a reload to see a write; a press that says nothing. Held:
`day-changed.test.ts`, `no-inline-results.test.ts`.

**S5 · No modal in the trading moment.** A condition or price alert is a calm strip line (+ an optional sound), never
over the chart or a card. Don't: a dialog that opens by itself. Held: the strip's specs. **One exception, the owner's ruling** (HOUG-1, D-1024): the
questions after a closing result open by themselves — WORK only, never over another dialog, and left in two keys through
their warning (§4 «After a result»). The fast plan's send dialog is no exception: it opens on his own last press (§4 «The
fast plan», D-1214).

**S6 · Speed is measured.** Analysis→plan and plan→send are facts the journal records for STATS-1. Don't: a speed
claimed and not stored.

**P1 · A price is never "about".** Latin tabular digits at the symbol's own decimals. Don't: a rounded or
locale-digit figure. Held: `no-locale-digits`, `sourceText.test.ts`.

**P2 · Every prefilled figure says where it came from** — «از سقف دیروز», «ATR×1.5», «پنل», «دستی» (§4 «Source
label»). A figure with no source does not enter a plan. Don't: a source only in a tooltip.

**P3 · Deviation from the plan is surfaced, not hidden.** An entry far from its level is a ⚠ row (`ENTRY_FAR`).
Don't: correcting it silently; blocking the save (C7).

**P4 · One decision per screen.** Don't: a second question stacked over a first; a modal over a modal.

**P5 · Anything made automatically is a draft until he touches it; a deletion keeps its 15-s undo.** Don't: an
automatic creation presented as his decision. Open for his ruling: the guard's recorded #trade (5L-B, D-426) is saved
as MetaTrader's record, not as a draft.

**P6 · Tested as it is used.** Geometry, the full keyboard path, every figure in the pack, and an e2e pinning the click
count of idea → send.

**P7 · A box he is typing in is never rewritten** (UX-12 item 2, his note #N-86QQX item 2; D-1092). While a field has
the focus its text is his: nothing derived, formatted, padded to the symbol's decimals or normalised replaces it — a
browser throws the caret to the end of a rewritten box, mid-price, in the trading moment. A box shows a new value only
when its own value moved by another box's edit (the volume a new stop re-sizes, the prices an entry carries along, the
1R target); a value that did not move keeps exactly the text on screen. Formatting is for a box he is not in (P1 holds
there). Do: every numeric field of the plan form, the trade form and the calculator. Don't: a "tidy" re-derivation of
every box on each edit; a controlled value re-formatted on each key. Held: `texts.test.ts` (every key of a stop typed with
the 1R target following), `keyboard-and-drafts.spec.ts` (the caret after each key, and a digit edited in the middle).

