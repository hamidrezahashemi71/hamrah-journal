# HAMRAH-JOURNAL — project constitution

A **local-only, single-user** trading journal for Hamidreza. It replaces a Telegram channel.
Its job: make writing a daily journal fast enough that he actually does it — and keep the codebase
cheap to change for years afterwards.

Read `SPEC.md` and `ARCHITECTURE.md` before writing any code — and **`UI_DESIGN_SYSTEM.md` before any session that
touches `client/`** (binding: tokens, components, patterns; DS-1). Where this file disagrees with `SPEC.md`, `SPEC.md` wins.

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
2. **The account balance is never stored.** It is derived every time from the registry's balance
   terms: a RESULT's net, and a TRADE's own commission and swap (R-b, D-312). A stored balance column
   means the model is wrong.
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
13. **Two tiers, and only one of them is the gate.**
    - **`pnpm verify:fast`** while working, and for red-proofs — preflight, typecheck, lint, and
      `vitest related` on what the diff touches. `--e2e` adds the whole (sharded) e2e suite.
    - **`pnpm verify` green before every commit** — typecheck, lint, unit, integration, e2e.
      Unchanged and never weakened. `verify:fast` is **not** a substitute and must never be
      reported as one.
    - **`pnpm verify --resume`** is still `pnpm verify`: it re-runs only the stages with no pass
      recorded for the working copy's **current tree hash** (any file change invalidates every pass).
      The gate is its last lines — `ready to commit: yes` and the `tree:` it names. An e2e shard
      whose every failure is the network is retried once by itself; anything else is listed as
      FLAKY, never retried (D-691, D-692).
    - **During work, only `verify:fast` and red-proofs on the one affected file. The full `pnpm verify`
      runs exactly once, at the end, before the commit — with `--resume` on any drop** (VERIFY-2, D-773).
    - **New e2e specs only for user journeys, geometry/RTL and cross-process paths.** UI logic goes to
      component tests (Vitest + jsdom). The e2e count does not grow for logic a component test can pin.
14. **Plan mode first, every session.** Show the plan, wait for approval.
15. Every non-obvious decision gets three lines in `ARCHITECTURE.md` §6: what, why, what it rules out.
16. After any diff touching schema, migrations, deletes, or the balance: run `data-integrity-reviewer`.
17. Before implementing any plan: run `scope-warden`.
18. **Never touch the owner's live services, or his live checkout.** His journal (8787) and the
    MetaTrader connector (18813) run from `C:\Forex Trading\hamrah-live` — a git worktree of this
    repository, detached at the last commit he released, with its own `dist/` and `node_modules` and a
    generated `live.json` naming his journal: `C:\Forex Trading\hamrah-data` once he has run
    `scripts\move-data.ps1`, `hamrah-journal\data` before it — one database, served from one place (DEPLOY-1,
    D-969; D-973). **Nothing in a test run needs any of it.** A session never writes inside
    `hamrah-live` (no checkout, install, build or file), never opens his `hamrah.db` (`hamrah-data`, or this
    tree's `data\` and `data.moved-*`), never runs `install-startup.ps1` (any switch), `release.ps1` or
    `move-data.ps1`, and never migrates a journal of his — his or the
    simulator's. Do not stop, restart, signal or reuse his services. On 2026-10-07 `install-startup.ps1
    -Stop`, run on the belief that `pnpm verify` needed 8787, killed both services twice; the `-Start` that
    followed applied migration 0012 to his real journal before verify had passed (D-291, D-290).
    `pnpm verify` is safe beside them and says so in its preflight. **There is no exception** (D-309):
    even his explicit instruction to stop them is unsafe in a session that can be suspended mid-sequence.
    What this tree holds — a new migration, uncommitted code — is invisible to his journal until he
    releases it. `/api/health` on 8787 (`code_root`, `commit`, `build`) and the connector's `/health`
    (`commit`) say what is live (D-308).
    **Amended by the owner's word, 2026-11-26 11:59:** a PLAN-ONLY session may read a COPY of his database
    (db + -wal + -shm together, in a scratch folder outside the repository), read-only, deleted before it
    stops, and says so in its report; a BUILD session never opens his data in any form; no session ever
    touches his live services, his live checkout or the live files themselves.
19. **A session's hand-over is one line** (DEPLOY-1, D-971; it replaced D-309's three commands). After the
    full `pnpm verify` is green **on the commit's own tree** — `ready to commit: yes`, and the `tree:` it
    names equals `git rev-parse <commit>^{tree}` (an untracked file in the gate's tree makes the commit
    unreleasable) — and the commit is made, the final message puts first, copy-pasteable:
    `powershell -ExecutionPolicy Bypass -File scripts\release.ps1 <commit>`, with what it should print
    (its checks; the image, if a migration is pending; both health answers naming `hamrah-live` and the
    commit) and the way back (`scripts/README.md`, "Going back"). He runs it when flat: it refuses an
    ungated commit, an open position or pending order (or a MetaTrader it cannot read), and a journal
    ahead of the commit. The session does not run it, builds no `dist/` for him (a release builds the live
    checkout's own), and applies no migration. A migration in this tree no longer downs his journal at a
    reboot. **Until the cut-over** — while `/api/health` on 8787 has no `code_root`, or names
    `hamrah-journal` — his journal still runs from this tree and a migration file here still downs it at
    the next sign-in: say that first; the hand-over is the same line, and its first run is the cut-over.

---

## UX rules — these ARE the product

The app competes with Telegram, which is very fast. If logging an entry here is slower, the project
failed regardless of how clean the code is.

1. **`Ctrl+V` pastes a screenshot from the clipboard straight into a card.** The single most
   important feature. He screenshots TradingView all day.
2. **Keyboard-first.** `N` new card, `1/2/3/4` pick the kind, `Ctrl+Enter` save. `Esc` and the × at the top
   close every modal; **while it holds unsaved edits they ask «تغییرات ذخیره نشده — بسته شود؟» first**, and
   «بستن» keeps a card's draft. A click beside a modal never closes it (owner's ruling, 2026-10-18, D-574,
   replacing D-538).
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
pnpm dev          # server + client — beside hamrah-live, set HAMRAH_DATA_ROOT=<a scratch folder> first (D-976)
pnpm verify       # the gate: typecheck + lint + imports (the MOD-0 ratchet, `pnpm imports`, D-1054) + test:unit + test:integration + test:e2e
pnpm verify --resume  # the same gate, skipping stages already green for this exact tree hash
pnpm verify --owner-go  # ONLY on his go: runs despite battery / an open position or order / 09:00–15:30 broker — recorded (D-1011)
pnpm verify:fast  # while working: preflight + typecheck + lint + vitest related   (--e2e adds e2e)
pnpm preflight    # just the report: what of his is running, and which ports this machine's run uses
pnpm test:watch
pnpm test:e2e           # all of e2e, as 4 parallel shards    (--shards=N to change the count)
pnpm test:e2e:one <f>   # one Playwright run, unsharded — for debugging a single spec
pnpm db:reset     # drop and re-migrate HAMRAH_DATA_ROOT's DB — refuses data/ unless its path is typed (D-202), his live journal always (D-973)
pnpm db:migrate   # the ONLY thing that upgrades an existing journal (D-294). Takes an image first. His: only via release.ps1
# his hand-over, run by HIM from this folder, never by a session (rule 19):
#   powershell -ExecutionPolicy Bypass -File scripts\release.ps1 <commit> [-AllowOpenPositions]
#   powershell -ExecutionPolicy Bypass -File scripts\move-data.ps1 [-Check]   (once: his data out of this tree, D-973)
pnpm notify:test  # the OWNER's check of the phone push: appends test lines to MetaTrader's notify queue. A session never runs it.
```

Each e2e shard has its own API port, its own Vite port and its own journal under `data-e2e/s<N>`.
No shard can land on 8787 or 18813, and a guard test asserts it (`server/dev/test-ports.test.ts`).
