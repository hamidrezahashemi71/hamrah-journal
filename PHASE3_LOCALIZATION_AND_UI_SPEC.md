# Phase 3 — Farsi with RTL, and Radix primitives

**Status:** APPROVED · **Owner:** Hamidreza Hashemi · **Written:** 2026-09-15
**Decided before use:** deliberately, so habits form on the final interface rather than on this one.

---

## 0. What was chosen, and what was not

| | |
|---|---|
| **Language** | Full Farsi, with the layout mirrored — labels, buttons, messages, and direction |
| **Styling** | **Radix primitives only.** CSS Modules and `design/tokens.css` stay. **No Tailwind, no shadcn** |

shadcn was considered and declined: it is Tailwind plus Radix plus copied components, which would
restyle all ~60 component files and retire `tokens.css` and `tokens.test.ts` — eleven days of
contrast and spacing work, replaced rather than improved. Radix alone buys the part that actually
matters (correct, tested interaction behaviour) at a fraction of the risk.

**The one sequencing fact that shapes everything:** RTL and any restyle both touch every
`.module.css`. They are one project, not two, and the component swaps happen **before** the direction
work so RTL is applied once to final components.

---

## 1. The rule that protects the last eleven days

> **The restyle and the translation are done when the app looks and reads different, and every
> existing behavioural test still passes unmodified.**

827 unit, 264 integration and 61 e2e tests encode what this app does. They are the safety net for a
change that touches every file. If a test has to change, that is a **behaviour** change and needs a
line in the decision log saying why — not a quiet edit to make a refactor go green.

**Corollary for e2e:** the suite selects elements by visible text. Translating the UI would break it.
**Pin the test locale to English.** RTL and Farsi get their own small set of specs that switch
locale explicitly. Do not rewrite 61 specs to accommodate i18n.

---

# Part A — numbers, and why this is not an ordinary localization

## 2. Latin digits. Always. In both languages. No exceptions.

Prices, volumes, money, percentages, R:R, balances, ticket numbers, times, day numbers — **every
digit in this app renders as `0123456789`**, and the decimal separator is always `.`.

Never `۴۴۰۰٫۰۰`. Never `Intl.NumberFormat('fa')`. Never `toLocaleString`.

Two reasons, both hard:

1. **He reads these numbers against MetaTrader and TradingView**, which show Latin digits. A journal
   that renders `۴۴۰۰.۰۰` beside a terminal showing `4400.00` is a misread trade waiting to happen.
   This app exists to make his record more reliable, not more localized.
2. **The formatting is already exact.** `shared/price.ts`, `risk/format.ts` and `Money.tsx` build
   strings from integers by construction. Routing them through a locale formatter reintroduces
   precisely what D-041 banned for clock times: a number whose appearance depends on the
   environment.

**Guard test.** Extend the existing AST guard family: no `Intl.NumberFormat`, no `toLocaleString`,
no `toLocaleDateString`, and no Arabic-Indic or Extended Arabic-Indic digit characters (`٠-٩`,
`۰-۹`) anywhere in the client. Prove it the §7 way — put a Persian-digit formatter in, watch it go
red, revert.

## 3. Numeric inputs stay LTR inside an RTL document

A text field holding `4400.00` must carry `dir="ltr"`. Without it the caret, the selection, and any
leading `-` behave wrongly in an RTL document — the classic RTL bug, and it lands on the fields he
types into most.

Applies to: entry, stop, target, volume, risk %, risk amount, balance, account size, clock time.

## 4. Latin runs inside Farsi text need isolation

A Farsi note containing `XAUUSD 4400.00` will reorder without bidi isolation. Wrap embedded Latin
runs in `<bdi>` or apply `unicode-bidi: isolate` where card bodies and open-plan rows render mixed
content. Test with a real sentence of his: Farsi words, a symbol, and a price in one line.

---

# Part B — direction

## 5. Direction is set once, at the document. Everything else is logical.

`<html lang="fa" dir="rtl">` / `<html lang="en" dir="ltr">`, set from the language preference.
Radix reads direction from its own `DirectionProvider`, wired to the same source.

**Every `.module.css` uses logical properties:**

| never | always |
|---|---|
| `padding-left` / `padding-right` | `padding-inline-start` / `padding-inline-end` |
| `margin-left` / `margin-right` | `margin-inline-start` / `margin-inline-end` |
| `border-left` / `border-right` | `border-inline-start` / `border-inline-end` |
| `left:` / `right:` | `inset-inline-start` / `inset-inline-end` |
| `text-align: left` / `right` | `text-align: start` / `end` |

**Guard test — this is the most important mechanical rule in the phase.** A test that scans every
`.module.css` and fails on a physical directional property. Without it, the next feature quietly
reintroduces an LTR assumption and nobody notices until the Farsi layout is wrong in one corner.

This project's whole record says the same thing: **a rule nothing enforces is a comment.**

## 6. Arrow keys follow what is on screen

In the lightbox, the arrow keys move in the **visual** order of the image strip. When the strip is
mirrored, `←` becomes "next". Same for any other directional key. Test both directions.

## 7. Where the preference lives

A UI preference is not journal data. `localStorage` is proportionate and needs no migration — but say
so as a decision, with the trade-off named (cleared browser data loses the setting, which costs one
click to restore).

Default to **Farsi**, since that is the owner's language and the reason this phase exists.

---

# Part C — strings

## 8. One file per locale, and the key sets must match

All user-visible text moves into `fa` and `en` locale files. Two guard tests:

- **Key parity** — both locales have exactly the same key set. A missing translation must fail the
  build, not fall back to a key name on screen.
- **No literal user text in components** — a lint rule against string literals in JSX text positions
  and in user-facing props (`aria-label`, `placeholder`, `title`). It will not be perfect; it does
  not have to be. It has to make adding an English-only string annoying enough to notice.

Without these two, the translation rots within three features.

## 9. The Farsi is written, not translated

The English copy — especially the warning strings `design:ux-copy` shaped in 11e — reads as English.
Its Farsi must read as Farsi, not as a rendering of English word order.

**The owner reviews every Farsi string himself.** Produce them as a list he can read in one pass, not
scattered through the diff. He writes Farsi natively; this is the one part of the phase where his
review is worth more than any skill.

---

# Part D — Jalali, and the trap inside it

## 10. Jalali is a display transform. It never touches storage.

`day` stays `YYYY-MM-DD` Gregorian in the database, in `occurred_at`, in URLs, in backups, in the
open-plans query, in every test fixture. Jalali is a rendering of that value and is **never parsed
back**.

This is the fourth way this project has had to get dates wrong, and it arrives from outside. The
standing ⚠ banner above `ARCHITECTURE.md` §6 applies unchanged.

## 11. The calendar structure stays Gregorian — and here is why

`SPEC.md` §3 defines a month as *a query over `cards.day`*. A Jalali month spans two Gregorian
months. Making the month view Jalali would therefore change the data model, the day tabs (1–30 of
*which* month?), the month navigation, and every month test.

**So: the month is Gregorian. Jalali appears as a secondary label, not as the structure.**

- the month header reads `September 2026 · شهریور–مهر ۱۴۰۵`
- a day tab keeps its Gregorian number; the Jalali date appears where a single day is identified
- nothing in the query layer changes

A true Jalali calendar is a separate decision with its own trigger, to be taken after real use — if
the Gregorian structure actually gets in his way. It is the kind of change that should be bought with
evidence, not assumed.

Note the one exception to §2 here: Jalali **year and month names** are Farsi words, which is fine.
The **digits** are still Latin.

---

# Part E — Radix

## 12. Each primitive, and what it replaces

`ARCHITECTURE.md` requires a dependency to say what it replaced. Adopt only these, and only these:

| primitive | replaces | why it earns its place |
|---|---|---|
| `@radix-ui/react-tabs` | the hand-rolled `DayTabs` | implements the WAI-ARIA tablist contract correctly — **this closes punch-list B1**, six sessions old, by using a correct implementation rather than hand-rolling it a seventh time |
| `@radix-ui/react-select` | the native `<select>` for Symbol and Direction | a native select cannot be styled. This is where most of "looks more professional" actually comes from |
| `@radix-ui/react-direction` | nothing | the direction provider Parts B and E both read |

**`design/Dialog.tsx` is not automatically replaced.** It currently uses native `<dialog>`, which
already gives focus trap, `Escape` and a backdrop, and it passed its browser check. Swap it **only
if** it demonstrably gains something — RTL handling, focus return, scroll lock — and say what, in the
decision log. Churn for consistency is not a reason.

Anything beyond this table needs its own justification. Do not adopt a primitive because it exists.

## 13. Punch-list B3 is hand work

Focus breaking on the last press of a reorder sequence, in the image strip. Radix does not cover it.
It is in the same area as the Tabs work, so do it in the same session while the context is loaded.
Six sessions old.

## 14. The polish pass improves `tokens.css` — it does not replace it

`design/tokens.css` is 9 KB and `tokens.test.ts` tests it, including the contrast work from day 10's
punch list. **That test keeps passing.**

Within the existing token system: the type scale, spacing rhythm, borders and elevation, focus rings,
and the numeric face used for prices and money. Six components — `Button`, `CardShell`, `Dialog`,
`Field`, `Money`, `Toolbar` — carry almost all of the app's surface; lifting those six lifts
everything.

Use `design:design-system` and `design:design-critique` if the plugin loads in the build environment.
If it still does not, say so and proceed.

---

## 15. Scope and the split

Roughly 25 hours. `scope-warden` rules the split; the seam that follows from §0 is:

1. **Guards and primitives first** — the logical-property guard, the digits guard, the direction
   provider, Radix Tabs (B1) and Select, B3. No language change, no visual redesign yet. Every test
   passes unmodified.
2. **Strings** — extraction, locale files, key-parity guard, the Farsi list for the owner to review,
   the toggle.
3. **Direction and polish** — the RTL layout pass over the final components, numeric input
   direction, bidi isolation, Jalali secondary labels, and the token pass.

The guards come first for the reason they always have in this project: they are what stops the rest
from rotting, and they are the only part that is cheap now and expensive later.

## 16. Out

- **No Tailwind, no shadcn.** Decided above.
- **No true Jalali calendar.** §11.
- **No MetaTrader, no statistics across cards, no `cards` rebuild.** Their triggers are unchanged.
- **No new features of any kind.** This phase changes how the app looks and reads. If it changes what
  the app does, something has gone wrong.
