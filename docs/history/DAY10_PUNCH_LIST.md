# Day 10 punch list — from the day-9 `web-design-guidelines` pass

The review ran on 2026-09-12 against every screen. **Everything it found that was correctness was
fixed on day 9** (see below). What is left is the polish tier, recorded here at file:line so day 10
starts with a list rather than an instruction. `SPEC.md` §8's third amendment records the move.

Constraints that bound every item: no light theme, no mobile layout, no CSS framework, no new
dependencies, density is a feature (UX rule 9), and profit/loss stay the only saturated colours
(D-031).

---

## Already fixed on day 9 — do not redo

| Was | Where | Now |
|---|---|---|
| **Dropping a non-image navigated the browser away**, destroying the unsaved card and its pasted screenshots | `ImageDropZone.tsx:25` | `preventDefault()` runs first, unconditionally (D-067) |
| Day tabs went **keyboard-dead** after any month change — every tab `tabIndex={-1}`, no way in | `DayTabs.tsx:49` | Falls back to the first tab when nothing is selected |
| **Focus dropped to `<body>`** every time any dialog closed | `Dialog.tsx` | Opener captured on mount, restored on unmount (D-068) |
| A stray **backdrop click discarded a written card** and its screenshots | `Dialog.tsx:43` | `dismiss="explicit"` on the card form (D-068) |
| Three colour uses **below WCAG AA**, including an interactive label and the money-format placeholder | `tokens.css` | `--text-faint` split from `--text-disabled` (D-069) |
| `.today` **invisible when selected** — which is its most common state | `DayTabs.module.css:48` | `box-shadow: inset`, so `.selected` cannot override it |
| Balance `…` meant both "loading" and "failed"; header **jumped ~9px** when it resolved | `MonthPage.tsx:108` | Placeholder inside `.balanceValue`; "Unavailable" on error |
| Both delete dialogs **dead-ended** — confirm disabled forever on a counts failure, no retry | `DeleteCardDialog.tsx:97`, `DeleteAccountDialog.tsx:85` | "Try again" |
| Picker **unfiltered**; a chosen PDF staged with a broken preview | `ImageDropZone.tsx:72` | Filtered through `imageFilesFrom` |
| Image alt text was the user's **filename read as digit soup** | `CardImages.tsx:39` | Name on the link, `alt=""` on the thumbnail (D-066) |
| Tab labels read "2026-09-09, 1 cards" | `DayTabs.tsx:47` | `shortDayLabel` + correct plural |
| `aria-label` on `Dialog` **duplicated** the visible `<h2>` | `Dialog.tsx:38` | `aria-labelledby` |
| Month in flight was **pixel-identical to an empty month** | `DayTabs` | `loading` prop + `aria-busy` |
| "New account" **hidden in the error state**, leaving no way forward | `AccountsPage.tsx:44` | Hidden only for the empty state |

---

## Done on day 10 — the two that were not cosmetic

Day 10's budget went to backup/restore and the health precondition, so the polish tier moved to
day 11 (`SPEC.md` §8, fourth amendment). These two did not wait, because neither is polish:

- **A5 (M10)** — the balance rail is `8rem` and the rail `Money` drops its currency. A rail too
  narrow for its number does not wrap or scroll under `overflow: hidden`; it loses digits, and a
  truncated balance is a **wrong balance on screen**.
- **A2 (M1)** — `--border-control` / `--border-control-hover` (D-077), used by `.control`. The trap
  found on the way: `--border-strong` is *darker* than the new resting value, so reusing it for
  hover would have inverted the interactive state. The guard test now asserts the 3:1 floor **and**
  the direction of the step.

Everything below is day 11's.

## Bucket A — under 15 minutes each

1. **H6 — no `<h1>` and no `<main>` on any screen.** `Toolbar.tsx:19` renders the title as a `<div>`,
   so every page's outline starts at `<h2>` with nothing above it, and "skip to main content" has no
   destination. Change to `<h1>`, add `margin: 0` to `.title` (a `<h1>` has a UA margin a `<div>`
   does not), and wrap the three page `.body`s in `<main>`. Nothing changes visually.
2. **M1 — control borders fail SC 1.4.11.** `--border` `#3a342c` on `--bg-raised` `#2a2620` is
   **1.22:1**; the fill does not rescue it either (`--bg-raised` vs `--bg-surface` is 1.14:1). Text
   inputs in a card dialog have no visible edge until hover. Add `--ink-450: #786e60` →
   `--border-control` (3.01:1 vs raised) and use it on `Field.module.css:19` `.control`.
3. **M4 — "Edit" on an account row appears to do nothing.** `AccountsPage.tsx:88` renders the panel
   *above* the list, focus stays on the Edit button, and `AccountForm.tsx:92` has
   `autoFocus={mode === 'create'}` — explicitly excluding edit. Make it unconditional: fixes
   feedback, focus and scroll position in one word.
4. **M6 — image controls are ~21px tall**, under the 24×24 minimum.
   `ImageStrip.module.css:67` has `min-width: 1.75rem` and no `min-height`. Add it.
5. **M10 — the balance rail clips six-figure balances.** `CardShell.module.css:8` is a fixed
   `6.5rem`; `1,234,567.89 USD` is ~115px and `CardList.module.css:7` sets `overflow: hidden`. **A
   truncated balance is a wrong balance on screen** — priority 2, not cosmetics, and prop accounts
   routinely run six figures. Widen to `8rem` and drop `currency` from the rail `Money` in
   `result/View.tsx:34` (the header states it once already).
6. **M11 — long account names overflow.** `Toolbar.module.css:11` `.title` needs `min-width: 0` +
   ellipsis (it currently pushes the actions off the edge); `AccountsPage.module.css:96` `.name` and
   `.meta` need the same. Farsi names are exactly the case that will hit this.
7. **M15 — raw hex in two components**, against `tokens.css:12`'s own stated rule.
   `Button.module.css:54` (`#fffaf2` — the brightest colour in the app, and not in the palette) and
   `Dialog.module.css:14` (`rgb(10 9 7 / 70%)`). Add `--ink-050` and `--bg-scrim`.
8. **L — `index.html:5`** has no `<meta name="theme-color" content="#14120f">`.
9. **L — `Dialog.module.css`** needs `overscroll-behavior: contain` (a tall card form scroll-chains
   to the page behind it) and `100vw` → `min(32rem, calc(100% - var(--space-8)))`.
10. **L — add a `.sr-only` utility to `tokens.css`.** Bucket B items 2 needs it; there is none today.
11. **L — `CardShell.module.css:77`** sets `font-variant-numeric` inline instead of using the
    `.tabular` utility that exists for it (and which also sets `font-feature-settings`).
12. **L — `DeleteCardDialog.tsx:76`** shows the raw ISO `{card.day}` while the row it is confirming
    shows `10 Sep`. Same value, two formats, in a dialog whose whole job is "is this the right row?".
13. **L — `Field.tsx`** has no `autocomplete` on any input, so browser autofill offers to complete
    "Name" and "Broker". Add `autocomplete="off"`. Also `spellCheck={false}` sits *after*
    `{...props}`, so no caller can override it — unlike `dir="auto"`, that one is not deliberate.
14. **L — `NewCardBar.module.css:34`** transitions the `background` shorthand; use `background-color`.
15. **L — `CardShell.module.css:14`** `.row:hover` is a **1.09:1** step — imperceptible.
    `--bg-raised` (1.24:1) would at least register.
16. **L — off-scale spacing** not from the 4px ramp: `CardShell.module.css:24` (`gap: 0.1rem`,
    `padding-top: 0.15rem`), `DayTabs.module.css:12` (`gap: 3px`), `AccountsPage.module.css:84,110`
    (`gap: 2px`), `Money.module.css:21` (`font-size: 0.85em`).

## Bucket B — larger

> **Closed on 12a: items 1 and 3.** B1 by `@radix-ui/react-tabs` with the day's body as its `tabpanel`
> (D-147, `e2e/day-tabs.spec.ts`); B3 by `aria-disabled` and focus placed after each move and removal
> (D-148, `e2e/strip-focus.spec.ts`). Both specs went red against the old code first. The note below is kept
> as it was written.
>
> **Still open after 11e, and first in line.** Items 1 and 3 below were planned for 11e (~2.5 h, design in
> the 11e plan) and cut by `scope-warden`, second in the brief's cutting order, behind margin. They are
> not built: no `#day-panel`, no focus-follows-selection, and `ImageStrip` still uses `disabled`. That makes
> six sessions. `SPEC.md` §8's 11e amendment schedules them as the next session's first item.

1. **M2 + M3 — the tablist contract, done properly.** One coherent piece:
   - `DayTabs.tsx:25` `handleKeyDown` changes the selection but **does not move DOM focus**, so
     focus is left on a now-`tabIndex={-1}` element and nothing is announced. Focus must follow
     arrow selection (`data-day` attribute + a container ref, focus after the state update).
   - Add `Home`/`End` → first/last day. Standard, and genuinely useful for "jump to the 1st".
   - `role="tablist"` with **no `tabpanel` anywhere** and no `aria-controls`. A screen-reader user
     hears "tab, 1 of 30, selected" and cannot find what it controls. Give `MonthPage.tsx:126`'s
     `.body` `id="day-panel" role="tabpanel" tabIndex={-1}` and point each tab at it.
2. **M7 + M9 — the live-region layer.** Needs bucket A item 10 first.
   - `ImageStrip.tsx:91` mounts the `aria-live` element *and* its text in the same commit, so it is
     usually not announced at all. The app's headline feature — paste, wait for decode — has no
     reliable non-visual feedback. Use a persistent region in `CardFormFrame`.
   - Nothing announces a save, or the new balance. After a write, focus `#day-panel` (from B1) and
     push "Card saved. Balance is now …" into the region.
3. **M5 — focus management in `ImageStrip.tsx:57`.** Removing the focused thumbnail drops focus to
   `<body>` mid-dialog. And pressing `→` on the second-to-last image makes the button you just
   pressed `disabled`, which blurs it — so the keyboard path breaks on the *last* press of a repeat
   sequence, which is exactly how reordering is done. Use `aria-disabled` + a no-op handler instead
   of `disabled`, and focus a neighbour after removal.
4. **M12 — navigations are buttons.** `Ctrl`/`Cmd`-click and middle-click do nothing anywhere in the
   app. `routeToHash` is already exported from `routes.ts`, so `<a href={routeToHash(...)}>` is
   nearly free. The account row (`AccountsPage.tsx:106`) is the one that matters. Day tabs stay
   buttons — tab semantics are right there.
5. **M13 — submit never moves focus to the first error.** `AccountForm.tsx:60`,
   `CardFormFrame.tsx:122`, and every `kinds/*/Form.tsx` `buildPayload` set errors and return, leaving
   focus on the submit button. In the Result form the failing field can be above the fold of a dialog
   that also holds a drop zone and a strip of screenshots. Best solved once inside `Field` rather than
   six times at the call sites.
6. **M14 — the month page is full-bleed** while the other two screens cap at 52rem
   (`MonthPage.module.css:49` has no `max-width`). On a wide monitor a card body becomes one 2000px
   line. Capping only `.body` would misalign the rail from the header balance, so this wants a shared
   `--page-max` token applied to all four bands.
7. **The remaining state gaps** from the day-9 states audit, below the daily-logging path:
   - No `onError` on any `<img>` (`ImageStrip.tsx:43`, `CardImages.tsx:36`) — a file missing from
     disk renders the browser's broken glyph with no message.
   - `thumbnail.ts:42` swallows a decode/encode failure silently by design; the strip then reserves
     no box and the layout jumps.
   - `useStagedImages.ts:77` clears a flag and says nothing.
   - `App.tsx:40` — the boot fetch failure is silent and relies on a *second* failing fetch to speak.
   - `AccountForm.tsx:85` — four `required` fields with no `error` wiring; server rejections land in
     the generic block rather than beside the field.
   - `useResource.ts` — `loading=false, error=null, data=null` is a real fourth state with no name
     and no rendering anywhere.
8. **L — three uncoordinated copies of the same uppercase micro-label** (`Field.module.css:7`,
   `MonthPage.module.css:37`, `NewCardBar.module.css:14`, with different letter-spacing). Worth one
   token pattern. Note while doing it: `letter-spacing` breaks Persian cursive joining — harmless
   today because every label is English, a trap if one is ever localised.

---

## Noted, deliberately not actioned

- `index.html:2` is `lang="en"` on a document whose card bodies are frequently Farsi. `dir="auto"`
  gets the visual right; a screen reader still reads Persian with an English voice. No clean fix
  without per-card language, which is a stored column and outside SPEC.md §2.
- Dialog-open state lives in `useState`, so a reload mid-edit loses *which* card was open. Day 9's
  drafts restore the content but not the fact that the dialog was open. Deliberate — reopening a
  dialog on load would fight the hash router for what the page "is".
- On a cold start with an empty hash, `listAccounts` fires twice (`App.tsx:22` and the
  `AccountsPage` that renders meanwhile) and the accounts screen flashes before the replace lands.
  One wasted local request; not worth a coordination mechanism.

## Reviewed and found good — do not "fix"

The native `<dialog>` (D-033) · `Field`'s render-prop id threading · `dir="auto"` and `spellCheck`
forced at `TextInput`/`TextArea` rather than per call site · `prefers-reduced-motion` handled by
zeroing the motion tokens · one global `:focus-visible` ring that is never removed · `:focus-within`
on hover-revealed controls · `@media (hover: none)` fallback on the strip · CLS prevention on both
image surfaces (`width`/`height` + `aspect-ratio` + a same-size placeholder) · reorder as buttons
rather than drag-and-drop · the paste listener on the `<form>` (D-053) · confirmations stating true
server-read counts with a non-destructive default focus · `role="alert"` on every error · `…` and
`−` U+2212 and `.tabular` throughout · `overflow-wrap: anywhere` on the entry column ·
`color-scheme: dark` with explicit `.select` colours · profit 8.41:1 and loss 6.58:1.
