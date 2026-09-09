# HAMRAH-JOURNAL — project constitution

A **local-only, single-user** trading journal for Hamidreza. It replaces a Telegram channel.
Its entire job: **make writing a daily journal fast enough that he actually does it.**

Read `SPEC.md` before writing any code. Where this file and `SPEC.md` disagree, `SPEC.md` wins.

---

## The budget — this is a hard constraint, not a preference

**3–4 working days, total.** Every decision is made against that budget.

When a choice is between *correct* and *elaborate*, take correct and small. When a feature is not in
`SPEC.md` §2, it does not get built, however easy it looks. If you believe something in scope cannot
be done inside the budget, **say so and propose a cut** — do not silently extend.

The `scope-warden` subagent must review every plan before implementation. Its verdict is binding.

---

## Stack — decided, do not re-litigate

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19 + TypeScript + Vite | fastest path, matches installed skills |
| Backend | Node 22 + Hono (or Express) + TypeScript | one process, no framework ceremony |
| DB | SQLite via `better-sqlite3`, synchronous | local file, zero setup, no ORM needed |
| Validation | Zod, schemas **shared** between client and server | one source of truth per shape |
| Images | files on disk under `data/media/`, **paths** in the DB | never BLOBs — keeps the DB small and backups trivial |
| Tests | Vitest (server logic + invariants) | fast; no e2e unless day 4 has room |
| Styling | plain CSS with design tokens (CSS custom properties) | no Tailwind config day, no CSS-in-JS runtime |

No Docker. No auth. No cloud. No ORM. No state-management library — React state + a thin fetch layer
is enough for this app's size.

---

## Non-negotiable engineering rules

1. **Money is integer minor units.** Every amount is an integer number of cents (`_minor` suffix on
   every such field and variable). Never a float, never `parseFloat` on money, never `toFixed` for
   storage. A test greps the source for float arithmetic on `_minor` identifiers and fails on a hit.
2. **The account balance is never stored.** It is derived — `initial_balance_minor + Σprofit − Σloss`
   over that account's RESULT cards. A stored balance column is a bug; if you find yourself writing
   one, the model is wrong.
3. **The journal day is a local calendar date**, stored as a `YYYY-MM-DD` string, decided by the
   user's own clock. Tehran is UTC+3:30 — the UTC date flips at 20:30 local, so a UTC-derived date
   would file evening entries under tomorrow. Timestamps are stored as ISO-8601 **with offset**.
4. **Referential integrity lives in the schema**, not in application code: real `FOREIGN KEY`
   constraints, `ON DELETE CASCADE` where the spec says cascade, and `PRAGMA foreign_keys = ON` set
   on every connection. Deleting a row must never leave an orphan.
5. **Deleting a card deletes its image files from disk**, in the same operation as the DB delete.
   No orphan files, ever.
6. **Every destructive action is confirmed and tells the truth about what it destroys** — "delete
   this card and its 3 images", with the real count.
7. **TypeScript strict.** No `any`, no `@ts-ignore` without a comment naming why.
8. **`pnpm verify` must pass before every commit** — typecheck + lint + tests.

---

## UX rules — these ARE the product

The app is competing with a Telegram channel, which is *very* fast. If logging an entry here is
slower than typing it into Telegram, the project failed regardless of code quality.

1. **Paste a screenshot from the clipboard with `Ctrl+V` directly into a card.** This is the single
   most important feature in the app — he screenshots TradingView constantly. If this does not work,
   nothing else matters.
2. **Keyboard-first.** `N` opens a new card, `1/2/3/4` pick the kind, `Ctrl+Enter` saves, `Esc`
   cancels. Never force a mouse trip for the common path.
3. **Time is filled automatically** from the system clock on create, and stays editable.
4. **Nothing is lost.** Drafts survive a reload. A failed save keeps the text on screen.
5. **Farsi is a first-class input language.** Every text field uses `dir="auto"` so Persian
   right-aligns and English left-aligns, in the same field, automatically. Numbers stay Latin.
6. **Dates show Gregorian and Jalali together** — he thinks in both.
7. **Dark theme is the default.** He works in dark chart software all day.
8. Empty states say what to do next, not "no data".

Use the installed frontend skills at the right moment — see `SPEC.md` §6. `ui-ux-pro-max` and
`bencium-controlled-ux-designer` for design decisions; `react-best-practices` and
`composition-patterns` while writing components; `web-design-guidelines` as the review pass.

---

## Commands

```bash
pnpm install
pnpm dev        # server + client together
pnpm verify     # typecheck + lint + test  — must be green before every commit
pnpm test
pnpm db:reset   # drop and re-migrate the local DB (dev only)
```

## Working style

- **Plan first, in plan mode.** Show the plan, wait for approval, then write code.
- One commit per meaningful step, conventional-commit style.
- After any change to the schema, migrations, or the balance calculation, run the
  `data-integrity-reviewer` subagent on the diff.
- Do not write a README, a CONTRIBUTING, or architecture docs. `SPEC.md` is the documentation.
