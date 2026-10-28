# Day 14c — cards that fold

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. 14a and 14b are committed.

**This is a short session — about 3.5 hours.** It carries two findings from real use, both about
writing a card rather than about the data in it.

> *میخوام این کارتها رو بتونم جمع کنم و فقط سطر اول رو بتونم ببینم. دیفالت باز شده باشن اما برای
> دفعات بعد با تغییر، ذخیره شون کن*

> *فیلد ساعت یک قابلیت داشته باشه که با یک تریگر دستی، ساعت رو از روی ساعت سیستم سینک کنه*

§1–§6 are the first. **§8 is the second, and it is the one that affects recorded data** — a plan
whose time is seven minutes stale degrades the only question the journal exists to answer later.

---

## Read

1. `client/features/cards/cardClick.ts` — **in full.** It decides today's most dangerous question.
2. `client/app/theme.ts` — the storage shape this must copy, not reinvent
3. `client/design/CardShell.tsx` and `CardShell.module.css`
4. `client/features/cards/kinds/*/View.tsx` — all five, and `kinds/types.ts`
5. `PHASE3_LOCALIZATION_AND_UI_SPEC.md` §12 — the Radix table
6. `CLAUDE.md`, `ARCHITECTURE.md`

## The rule, unchanged

> **Every existing behavioural test passes unmodified.**

Today that rule is not a constraint, it is a design requirement — see §2.

---

## 1. Collapsible, not Accordion

He said *آکاردئونی*, but an Accordion opens one panel at a time and that is the opposite of what a day
view needs. **`@radix-ui/react-collapsible`**, one per card, each independent.

`<details>`/`<summary>` was considered and is not it: the height cannot be animated without
workarounds, and 13b's motion tokens exist to be used. Note in the decision that `summary` is already
in `OWN_CLICK_SELECTOR`, so someone once thought the same thing.

Record what the dependency replaced, per `CLAUDE.md`.

## 2. Default expanded — and this is not a preference, it is what keeps the suite honest

Every e2e spec that reads a card's content reads it because the content is on screen. **Collapsed by
default would break them, and "fix the tests" is precisely what the phase rule forbids.**

So the default is expanded, the existing specs pass untouched, and the collapsed state is what the new
specs assert. If any existing spec still fails, that is a finding about the implementation, not a
reason to edit the spec.

## 3. What "the first row" is, per kind

The header row alone — `13:57 · M15 · #analysis` — identifies nothing. Collapsed must still answer
*"what is this card?"* at a glance, or folding makes the day less readable rather than more.

> **Collapsed = the `CardShell` header + the kind's first content line. Everything below it is hidden.**

| kind | the line that stays |
|---|---|
| `#plan`, `#trade` | the position's identity line — symbol, direction, volume (`XAUUSD خرید · 0.04`) |
| `#result` | the money |
| `#analysis`, `#note` | the first line of the prose, clipped with an ellipsis — never re-wrapped |

**This is a per-kind function on the registry, not a `switch (kind)`.** `shared/card-kinds/` and
`client/features/cards/kinds/index.ts` are the only places a kind may be named; the registry test
already enforces it and will catch you.

The prices, the risk line, the R:R, the break-even, the prose and the screenshots all hide.

## 4. The click surface — read `cardClick.ts` before writing anything

The card surface already opens the card, and `OWN_CLICK_SELECTOR` already lists `button`. So **a
chevron that is a real `<button>` in the header is excluded from the open-surface for free.**

That is exactly the situation yesterday's `data-integrity-reviewer` finding was about: *the code
already did the right thing, and nothing held it there.* So:

- **Assert it.** Clicking the chevron folds the card and does **not** open the editor.
- **Assert the converse.** Clicking the header beside the chevron still opens the card. A collapse
  toggle that swallows the whole header would take away the gesture he uses most.
- Prove it the §7 way: give the chevron `onClick` without the guard — or make it a `<div>` — watch the
  new test go red for that reason, revert.

**Do not make the card surface toggle the fold.** One surface, two meanings, is the ambiguity
`PHASE2_CARD_INTERACTION_SPEC.md` §3 spent a day removing. And 14b just put copy icons inside the plan
card: they are `<button>`s too, so they are already safe — check that they still are.

Keyboard: the chevron is in the tab order, `aria-expanded` correct, `aria-controls` pointing at the
panel. Radix does most of this; verify rather than assume.

## 5. Where the state lives — two different lifetimes, on purpose

### Per-card, this view only

Which cards are folded right now is **React state in the day view.** It does not persist.

**Do not key per-card state by card id in `localStorage`.** A year of journalling is thousands of
keys that never expire, to remember something he does not actually want remembered — that card #47
was folded last March. Write that reasoning in the decision, because the next person will think
storing it is the kind thing to do.

### The preference, persisted

One key, `localStorage`, **built to `theme.ts`'s shape exactly**: a named key constant, a `read` that
returns `null` when absent or unparseable, a `write` that returns `false` when the browser refuses,
every access in `try`/`catch`, and a pure resolve function that is testable with no DOM.

```
hamrah.cards.collapsed   — "cards start folded"   default: false (expanded)
```

That is what "remember it for next time" means here: not a thousand card states, but how the day
opens. Put the control where he will find it — beside a **fold all / unfold all** on the day, which is
the thing he will actually reach for on a busy day.

`D-145`'s reason applies unchanged: a UI preference is not journal data. No row, no migration, nothing
in a backup.

## 6. The motion, at last

This is where 13b's tokens finally get used, and it is the natural home for the part of §5 that
`scope-warden` cut from 13c. Height transition on fold and unfold, 120–200 ms, one easing,
`prefers-reduced-motion` honoured with the tokens at zero.

**One decision to make explicitly and write down:** whether the hidden content stays mounted. Unmounted
means a folded card does not fetch its screenshots — a real win on a busy day — but Radix cannot
animate a height it does not have. Pick one, state the trade-off in the decision, and do not leave it
implicit.

## 7. The Farsi

Five or six strings at most — fold, unfold, fold all, unfold all, and §8's. `FARSI_COPY_REVIEW.md`'s
approved vocabulary and R1 (`کنید`). **Show the list and stop for approval before committing the copy.**

---

## 8. "Now" on the time field — about an hour, and it is not cosmetic

He opens the form, reads the chart, decides, and saves seven minutes later. The time field still says
when he **opened** the form. Every plan he writes is a few minutes early, and *"did I plan this before
the move?"* is the one question the journal exists to answer later.

### It already exists — call it again

`shared/time.ts` says a new card's time *"is auto-filled from the system clock (UX rule 3)"*. So the
mechanism is there; what is missing is a way to run it a second time.

> **The button calls exactly the code path that filled the field at mount. One source of "now", not
> two.**

A second `new Date()` somewhere else is D-003 at the size of a timestamp. `nowIsoWithOffset` and
`localDay` are the functions; the offset is read from the date itself, and that stays true here.

Note for the report: **the browser's clock is the Windows clock.** No server call, no separate
reading, and deliberately not the server's clock — the card records when *he* was there, and the data
root is configurable now.

### It must never touch `day`

`CardWhenFields`'s own header says it, and so does `ARCHITECTURE.md`'s ⚠ banner:

> **`day` and `occurred_at` are independent.** `day` is the tab a card is filed under; the instant is
> when it happened.

The tab is his decision. A button that quietly moved a card to another day because the clock passed
midnight would be D-024, D-026 and D-045 for the fourth time. **Sync the clock. Never the day.**

### And it is absent when it would lie

On a new card the instant's date comes from the tab, and `instantDate` is not even rendered. So on
**yesterday's** tab, setting the time to the current clock produces an instant that is a day off —
a fabricated moment that looks exactly like a real one.

> **The control is present only when the instant the card carries is dated today.** Otherwise it is
> not there at all.

Absence over a guess, the same rule as an unset Direction and a missing target. Assert both halves:
present and working on today's tab, absent on an older one.

### The rest

- It sits **in `CardWhenFields`**, so every kind that has a time field gets it. It is a property of the
  field, not of a kind — restricting it to `#plan` would mean a prop whose only job is an asymmetry,
  and `#trade` has the same problem for the same reason.
- A `<button>`, so `OWN_CLICK_SELECTOR` already excludes it from the card surface — but this is inside
  a form, not on a card, so check rather than assume.
- It runs through `normaliseTimeInput`'s output shape, `HH:MM`, 24-hour. It does not bypass the
  field's own normalisation.
- Keyboard reachable, labelled by what it does, not by an icon name.

---

## What today is NOT

- **No layout or palette changes.** 13a and 13b settled those.
- **No change to what an expanded card shows.** Only what a folded one hides.
- **No skeletons.** Still deferred, still recorded in D-201.
- **No per-card persistence.** §5 says why.
- **No new card kind, no schema change, no migration.** Nothing today touches the database at all.
- **No automatic re-syncing of the time.** §8 is a button he presses. A field that silently follows
  the clock would overwrite a time he typed on purpose.

## The sequence

1. Read `cardClick.ts` and `theme.ts` first, then `CardWhenFields.tsx` and `shared/time.ts` for §8.
2. Plan in plan mode. **About 3.5 hours. If the plan is over 5, something has been added.**
3. Run **`scope-warden`**. Binding. Tell it §2, §4 and §8 are not cuttable — §8 because it is the only
   item here that changes what gets recorded, and it is an hour.
4. Show the plan and wait.
5. Build: **§8 first** — it is the shortest and the only one that affects data. Then the registry's
   summary line → the Collapsible and its chevron → the click-surface assertions → the preference →
   the motion. Stop at the Farsi list.
6. `pnpm verify` and `pnpm test:smoke` green, both directions, both themes, **no existing test file
   modified** — see §2.
7. Append decisions. Commit.
8. Hand him a browser list: fold each of the five kinds and check the line that stays; fold, reload,
   and confirm the day opens the way the preference says; click a header beside the chevron and
   confirm the card still opens; and the same in Farsi, where the chevron must sit on the correct side.
   **For §8:** open a plan form, wait a minute, press it, and check the time moved and the day did
   not — then open a card on an older tab and confirm the control is not there.

## Done means

A day with four cards on it fits on one screen when he wants it to, each folded card still says what
it is, the gesture that opens a card for editing is untouched, and the app opens tomorrow the way he
left it — without remembering a thousand things it has no business remembering.

And the time on a plan is the minute he committed to it, not the minute he opened the form.

---

## On premises

Verified, by reading the files on 2026-09-16: `cardClick.ts` in full — `OWN_CLICK_SELECTOR` is
`'a, button, input, select, textarea, label, summary, dialog, [contenteditable], [data-own-click], [data-prose]'`
and `clickOpensCard` returns `false` for anything matching it — and `client/app/theme.ts` in full, which
is the storage shape §5 refers to. Also verified: 14b's `clipboardValue.ts` exists, so the copy buttons
are in the plan card as of this session.

Not verified: what `CardShell` renders in its header today, whether any kind's `View` already has a
line that can serve as §3's summary, and whether `@radix-ui/react-collapsible` is already a dependency.

If anything here does not match the repo, the repo is right — say so rather than working around it.

Start by reading.
