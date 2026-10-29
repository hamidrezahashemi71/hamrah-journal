# UI_DESIGN_SYSTEM v0 — tokens, type, charts, RTL (raw material for DS-1)

> Imported into the repo on 2026-10-29 from the Claude Project doc `claude/UI_DESIGN_SYSTEM.md` (written 29 Aug 2026 for the
> earlier TEDP/HAMRAH architecture, amended 2026-09-07). It was never in this repo; every brief that cited
> `UI_DESIGN_SYSTEM.md` was read against `client/design/` + `tokens.css` instead. DS-1 turns this into the binding
> `UI_DESIGN_SYSTEM.md` at the repo root, derived from the code that exists. Sections marked (v0-only) describe the old
> architecture and are kept only as history.

**Project:** HAMRAH (Trading Assistant App) · **Layer:** spec #6 of 7 (master spec §13)
**Date:** 29 August 2026 · **Status:** draft for approval
**Depends on:** master spec §6 (visualization standards) and §8 (UX/i18n); `ANALYTICS_SPEC.md` (what may be displayed and how)
**Amended:** 2026-09-07 — §6 drawdown-context chart changed from a 50-dot quantile dotplot to a 5-quantile layered strip + realised marker. Reason: the sealed analytics 1.0.0 snapshot exposes only p5/p25/p50/p75/p95 for `max_drawdown_r`'s bootstrap band, and the binding law "charts consume snapshots only — no chart computes a statistic" forbids the chart from reconstructing 50 quantiles it was never given.
**Posture:** this document pins the *rules and tokens*; component-level pixel decisions belong to implementation, made inside these rules. Where a rule here conflicts with a pretty idea later, the rule wins until amended here.

---

## 1. Character

A calm, quiet instrument — closer to accounting software than to a trading terminal. The app must feel the same on a red day and a green day: **no celebratory or alarming art direction tied to P&L**, no pulsing reds, no confetti. Excitement is the enemy of the behaviour this product exists to build. Density is medium-high (a professional daily tool, not a landing page), motion is functional only (`prefers-reduced-motion` honoured, nothing decorative over 150ms).

---

## 2. Design tokens (single source: `tokens.css`)

### 2.1 Colour architecture

Semantic tokens only in components; raw palette values live one layer down. Light and dark themes are two mappings of the same semantic set, both shipped from day one.

| Semantic token | Role |
|---|---|
| `surface / surface-raised / surface-sunken` | app background layers |
| `ink / ink-secondary / ink-faint` | text hierarchy |
| `accent` | one restrained brand hue (interactive elements, focus) |
| `positive / negative` | profit/loss — **never the only carrier of meaning** (§2.2) |
| `warn / info` | badges, flags |
| `band` | uncertainty fills (bands, CI whiskers) — a neutral, deliberately un-exciting hue |
| `chart-1 … chart-6` | categorical series, colourblind-safe set, contrast-checked on both themes |
| `practice` | (added 2026-10, SIM-3) the simulator's band colour — the one hue that says "this is not the real journal" |

### 2.2 The redundancy rule (binding)

Profit/loss, deviation severity, and band position are always encoded by **colour + at least one other channel**: sign glyph (＋/−), position, icon, or text. The full UI must pass a monochrome screenshot test — every state readable with colour stripped. This is both accessibility (deuteranopia makes red/green worthless) and honesty (colour-only encoding invites glance-reading of exactly the numbers that need reading).

### 2.3 Space, radius, elevation

4px base grid; spacing scale `4 8 12 16 24 32 48 64`; radius `6 / 10` (controls / cards); two elevation levels only. Nothing floats without a reason.

---

## 3. Typography

| Script | Family | Notes |
|---|---|---|
| Latin | **Inter** (variable) | UI and data |
| Farsi | **Vazirmatn** (variable) | line-height 1.7 vs Latin 1.5 — Persian needs the leading |
| Numeric data | Inter, **`font-variant-numeric: tabular-nums`** everywhere numbers align (tables, tiles, prices) | non-negotiable: proportional figures make columns unreadable |

Both fonts **self-hosted** (no font CDN — local-first applies to assets too). Type scale (px): `12 · 13 · 14(base) · 16 · 20 · 24 · 32`, max two weights per screen (regular, semibold). **Numerals policy (UX rule 5):** all data numerals are Latin digits in both locales; Persian digits may appear only inside AI-narrated prose. Prices render with the venue's exact decimal count, R values to two decimals, percentages to one.

---

## 4. Application shell (v0-only — the current app's shell is the day view + sidebar of UX-1; keep only the two laws below)

**Badges are states, toasts are events.** Anything requiring action is a persistent badge that survives restart; toasts are for completed actions only and never carry information available nowhere else.

Keyboard: full app navigable without mouse; the plan form optimised for numeric entry (auto-advance, steppers sized to the symbol's tick).

---

## 5. Component anatomy (v0 — DS-1 replaces this with the inventory that exists: Button, IconButton, InfoHint, Field, Box/Accordion, Chip, Tooltip, Toast, Modal, SideColumn box, card header slot)

### 5.1 Metric tile — the atom of every dashboard

```
┌───────────────────────────────┐
│ Expectancy (net)         ⓘ   │   ⓘ = the metric's definition, verbatim, on hover/focus
│ +0.14 R  [−0.02, +0.31]       │
│ n = 34 (3 excluded) · demo    │
└───────────────────────────────┘
```

Value + n + slice label are **one component**; there is no tile variant without them. Below `n_min` the tile renders its defined insufficient state: muted, no value («نمونه کم»). Money tiles are a paired variant showing gross and net together (R5: dollars beside R).

### 5.2 Trade card / row

Direction glyph, symbol, setup ref, net R (sign + colour), stamps/chips. The card never editorialises; a chip says `SIZE 1.38% > 1.10%`, not "you oversized".

### 5.3 Blocking checklist (plan / send flow)

Focused mode — no P&L anywhere in view while committing. Rule text verbatim, one item at a time; the commit button is disabled until all items pass and shows *why* when disabled (this is today's send dialog with its gate rows and «اصلاح»).

---

## 6. Chart specifications (for STATS-1)

Global rules: **all charts LTR in both locales**, Latin digits, no dual y-axes ever, no pie charts, axes always labelled with units (`R`, `%`, `USD`), tooltips show exact values + n, every chart's title is the question it answers.

| Chart | Spec |
|---|---|
| **Equity over time** (the flagship, Toma) | x = broker day, y = balance AND equity in USD; peak, R31 total-limit line and R30 daily basis drawn; no zoom-to-flatter — y-domain fixed. |
| **R histogram** | 0.25R bins centred on 0, zero-line emphasized, mean drawn as a point *on* the distribution — the distribution is the object, the mean is annotation. |
| **Drawdown context** | realised max DD as a labelled marker on a 5-quantile layered strip (p5–p95 lightest, p25–p75 mid, p50 tick), horizontal, x in R and in %. |
| **Entry-hour heatmap** | hour-of-week grid, allowed-hours window overlaid as an outline; descriptive — no significance styling. |
| **Behavioural flag sparkline** | per flag: rolling value vs its declared threshold line; threshold always drawn, so "flagged" is visibly a rule, not a mood. |

Chart components consume the analytics views only (ANALYTICS-1) — no chart computes a statistic itself.

---

## 7. RTL and i18n mechanics

1. **CSS logical properties only** — `inline-start/end`, `block-start/end`; a lint bans physical `left/right` properties in app CSS (allowlist: chart internals, which are LTR by rule).
2. `dir` set at the document root from locale (`fa → rtl`); every component verified in RTL as part of review, not assumed.
3. **Mirroring exceptions (fixed list):** charts, numeric inputs and prices, code/hashes, progress-toward-completion indicators, media timestamps. Everything else mirrors.
4. Strings via the locale files (`locale/fa.ts`, `locale/en.ts`), no concatenation; **no string literal in JSX** so the second locale can never rot. Every new label passes through FARSI_COPY_REVIEW.
5. Dates: Gregorian primary everywhere data is shown (broker reality), Jalali secondary where the trader reads calendars; broker time with local time beside it (WRAP-3-LIVE item 2).

---

## 8. Accessibility & quality bars

WCAG 2.1 AA: contrast ≥ 4.5:1 body / 3:1 large text *verified on both themes for every token pair in CI* (automated check on `tokens.css`); full keyboard operability with visible focus (`accent` 2px outline); `prefers-reduced-motion` collapses all transitions; every icon-only control has an aria-label and a tooltip.

**Visual testing:** Playwright screenshot suite across `{en-LTR, fa-RTL} × {light, dark}` for every screen in a seeded dataset; the monochrome test (§2.2) runs as a greyscale pass over the same matrix; axe-core checks in the same suite.

---

## 9. Non-goals

No theming beyond light/dark, no user-configurable dashboards (a closed metric set deserves a designed layout, not a widget builder), no mobile app (responsive down to the app's minimum width only), no animation library.
