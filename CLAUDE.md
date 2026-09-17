# HAMRAH-JOURNAL — project constitution

A **local-only, single-user** trading journal for Hamidreza. It replaces a Telegram channel.
Its job: make writing a daily journal fast enough that he actually does it — and keep the codebase
cheap to change for years afterwards.

Read `SPEC.md` and `ARCHITECTURE.md` before writing any code. Where this file disagrees with
`SPEC.md`, `SPEC.md` wins.

---

## Priorities, in order. Every trade-off resolves down this list.

1. **Maintainability.** The cost of the *next* edit matters more than the speed of this one.
2. **Correctness.** Data is never lost, never silently wrong.
3. **Usability and craft.** Fast to use, pleasant to look at.
4. **Speed of delivery.** ~10 working days. Real, but it yields to 1–3.

**The extra days over the original estimate go into structure, types and tests — not into features.**
The scope fence in `SPEC.md` §2 is unchanged. A bigger budget is not permission for a bigger app;
it is permission to build the same app properly.

---

## Stack — decided, with the reasoning, so it is not re-litigated

| Layer | Choice | Why this and not the obvious alternative |
|---|---|---|
| Frontend | React 19 + TypeScript + Vite | matches the installed skills; Vite has no config day |
| Backend | Node 22 + **Hono** + TypeScript | tiny, typed, and its RPC client gives end-to-end types with no extra dependency |
| DB | SQLite via `better-sqlite3`, synchronous | one file, no server, no async colouring for a single user |
| DB access | **hand-written SQL inside a repository layer** — no ORM | three tables that will barely change. An ORM buys type-safety we get from tests, and costs a dependency that must be migrated for years. See `ARCHITECTURE.md` D-002. |
| Validation | **Zod** in `shared/`, one schema per shape, types inferred | the schema is the single source of truth for client, server and DB row shape |
| Images | files on disk under `data/media/`, paths in the DB | never BLOBs — keeps the DB small, makes backup a folder copy |
| Tests | Vitest (unit + integration) and Playwright (a few flows) | the regression net is what makes future edits cheap |
| Styling | plain CSS + design tokens as custom properties | no build-time CSS framework to upgrade; tokens are the design system |

No Docker, no auth, no cloud, no ORM, no state-management library, no CSS framework.
**Every dependency added later needs a line in `ARCHITECTURE.md` saying what it replaced.**

---

## Non-negotiable engineering rules

### Data correctness
1. **Money is integer minor units.** Every such field and variable ends in `_minor`. No float
   arithmetic, no `parseFloat`, no `toFixed` outside the single display formatter. A guard test
   scans the source and fails on a hit.
2. **The account balance is never stored.** It is derived from RESULT cards every time. A stored
   balance column means the model is wrong.
3. **The journal day is a LOCAL calendar date** (`YYYY-MM-DD`), from the user's own clock. Tehran is
   UTC+3:30 — *ahead* of UTC — so `toISOString().slice(0,10)` gives a date that is the same or
   **earlier**, never later: an entry written between midnight and 03:30 local is filed under
   **yesterday**, which is exactly when the New York close gets journalled. Use `localDay()`.
   Instants are stored as ISO-8601 with offset.
4. **Integrity lives in the schema**: real `FOREIGN KEY … ON DELETE CASCADE`, `CHECK` constraints,
   and `PRAGMA foreign_keys = ON` on every connection, set in the one factory everything must use.
5. **Deleting a card marks it deleted and keeps its images** (14e, D-218), so it can be restored whole.
   Whatever *does* remove rows — deleting an account — removes their image files in the same operation.
   No orphan rows, no orphan files, ever.
6. Every destructive action is confirmed and states the true child counts.

### Code structure
7. **The card-kind registry is the only place that knows about kinds.** `switch (kind)` anywhere
   else is a defect — see `ARCHITECTURE.md` §3. Adding a fifth card kind must touch one folder.
8. **Layers only call downward**: `http → domain → repository → db`. The domain layer is pure —
   no SQL, no `fs`, no `Date.now()` passed implicitly. Anything pure is trivially testable, and
   testable is what "maintainable" actually means here.
9. **Feature folders, not type folders.** `features/cards/…`, never `components/ hooks/ utils/`
   holding unrelated things.
10. **TypeScript strict, no `any`, no `@ts-ignore`** without a comment naming the reason.
11. No file over ~250 lines and no function over ~50 without a reason you can state.
12. Components take explicit variants, not boolean-prop soup (`composition-patterns` skill).

### Process
13. **`pnpm verify` green before every commit** — typecheck, lint, unit, integration, e2e.
14. **Plan mode first, every session.** Show the plan, wait for approval.
15. Every non-obvious decision gets three lines in `ARCHITECTURE.md` §6: what, why, what it rules out.
16. After any diff touching schema, migrations, deletes, or the balance: run `data-integrity-reviewer`.
17. Before implementing any plan: run `scope-warden`.

---

## UX rules — these ARE the product

The app competes with Telegram, which is very fast. If logging an entry here is slower, the project
failed regardless of how clean the code is.

1. **`Ctrl+V` pastes a screenshot from the clipboard straight into a card.** The single most
   important feature. He screenshots TradingView all day.
2. **Keyboard-first.** `N` new card, `1/2/3/4` pick the kind, `Ctrl+Enter` save, `Esc` cancel.
3. **Time auto-filled** from the system clock on create, still editable.
4. **Nothing is lost.** Drafts survive a reload; a failed save keeps the text on screen.
5. **Farsi is first-class.** `dir="auto"` on every text field so Persian and English align correctly
   in the same field. Numerals stay Latin.
6. **Gregorian + Jalali dates together.**
7. **Dark theme by default.** He works in dark chart software all day.
8. Empty states say what to do next.
9. **Density matters.** A journal is read by scanning. Prefer compact, scannable rows over airy cards.

Load the skills at the right moment — `SPEC.md` §7 has the table.

---

## Commands

```bash
pnpm install
pnpm dev          # server + client
pnpm verify       # typecheck + lint + test:unit + test:integration + test:e2e
pnpm test:watch
pnpm db:reset     # drop and re-migrate HAMRAH_DATA_ROOT's DB — refuses data/ unless its path is typed (D-202)
```
