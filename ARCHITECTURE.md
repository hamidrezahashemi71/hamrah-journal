# HAMRAH-JOURNAL — architecture

This document exists for one reason: **so that a change six months from now is cheap.**
It says where things live, why, and how to make the edits that are actually likely.

---

## 1. Layers

```
                     shared/                    (Zod schemas, types, card-kind registry)
                        ▲          ▲
                        │          │
   client/  ────────────┘          └──────────  server/
   ├── app/            routing, providers        ├── http/        routes, request/response only
   ├── design/         tokens, primitives        ├── domain/      PURE logic — money, balance, ordering
   └── features/       one folder per feature    ├── repository/  ALL SQL lives here
       ├── accounts/                             └── db/          connection factory, migrations
       ├── journal/                                   media/      file storage on disk
       └── cards/
```

**Calls go downward only.** `http → domain → repository → db`. A route never writes SQL; a
repository never contains business rules; the domain layer never touches `fs`, the clock, or the DB.

Why this matters here: the domain layer ends up as a handful of pure functions
(`parseMoneyToMinor`, `runningBalance`, `nextSortIndex`, `localDay`). Pure functions are testable
without a database, and cheap tests are what keep future edits cheap. Everything impure is pushed to
the edges where it is small and boring.

**`shared/` is imported by both sides and imports neither.** It holds the Zod schemas and the types
inferred from them, so a field added in one place cannot be forgotten in the other — TypeScript
fails the build instead.

---

## 2. Why no ORM (decision D-002)

Three tables, a fixed shape, and a single user. An ORM would buy compile-time column safety and cost
a dependency to be migrated across major versions for as long as the app lives.

We get the same protection more cheaply: **all SQL is confined to `server/repository/`**, and every
repository function has an integration test running against a real temporary SQLite file. If a column
is renamed, the integration suite goes red immediately — the same feedback loop as a type error, and
it also proves the behaviour, which a type never does.

The rule that makes this work: **no SQL string outside `server/repository/`.** If you find yourself
writing a query in a route, the repository is missing a function.

---

## 3. The card-kind registry — the most important structure in this codebase

The app has four card kinds today (Analysis, Trade, Result, Note) and will very likely gain a fifth.
The naive implementation spreads `switch (kind)` across the form, the list, the validator, the API
and the styles — so adding one kind means finding and editing eight places, and missing one is a
silent bug.

Instead, **each kind is one folder that declares everything about itself**, and the rest of the app
reads the registry.

```
shared/card-kinds/
├── index.ts            # the registry: { ANALYSIS, TRADE, RESULT, NOTE }
├── types.ts            # the CardKindDefinition interface
├── analysis.ts
├── trade.ts
├── result.ts
└── note.ts

client/features/cards/kinds/
├── index.ts            # kind id -> { Form, View }
├── analysis/{Form.tsx,View.tsx}
├── trade/{Form.tsx,View.tsx}
├── result/{Form.tsx,View.tsx}
└── note/{Form.tsx,View.tsx}
```

```ts
// shared/card-kinds/types.ts
export interface CardKindDefinition<S extends ZodTypeAny = ZodTypeAny> {
  id: CardKindId              // 'ANALYSIS' | 'TRADE' | 'RESULT' | 'NOTE'
  hashtag: `#${string}`       // fixed, rendered — never typed by the user, never stored
  label: string
  accent: string              // design token name, not a hex value
  schema: S                   // the Zod schema for this kind's payload
  hasImages: boolean
  affectsBalance: boolean     // only RESULT, today
}
```

### The binding rule

> **`switch (kind)` / `if (kind === …)` may appear only inside `shared/card-kinds/` and
> `client/features/cards/kinds/index.ts`. Anywhere else it is a defect.**

A lint rule enforces this. It is worth enforcing mechanically because it is the exact thing that
decays first under time pressure.

### Recipe — adding a fifth card kind

This should take under an hour. If it takes longer, the registry has leaked and that is the bug.

1. `shared/card-kinds/<new>.ts` — the definition and its Zod schema.
2. Register it in `shared/card-kinds/index.ts`.
3. Widen the `kind` CHECK constraint in a **new** migration (never edit an applied one).
4. `client/features/cards/kinds/<new>/{Form.tsx,View.tsx}`, registered in that folder's `index.ts`.
5. Add the kind to the fixture used by the e2e test.

Nothing else. No route change, no repository change, no list-rendering change.

> **Day 9 removed a step from this list**, and that is the shape every future change here should
> take. It used to read *"add the kind to the keyboard-shortcut map (`5`)"*. The map now derives
> each digit from the kind's index in `CARD_KIND_LIST` (D-064), so the fifth kind gets `5` for
> free. The same day, the balance query stopped naming a kind and started reading `affectsBalance`
> off the registry (D-061) — a step that was never written down here but was real all the same.
>
> If a change would make this recipe *longer*, that is the signal to look for the registry field
> it should be reading instead.

> ### ⚠ STOP `pnpm dev` BEFORE YOU CREATE OR EDIT ANY `.sql` FILE
>
> **On this machine, saving a migration runs it.** `pnpm dev` runs the server under `node --watch`,
> which restarts on any file change, and `server/main.ts` migrates at startup — against the **real
> journal**, because that is what a normal `pnpm dev` points at (D-055, D-059).
>
> It has already happened once. On 2026-09-12 writing `0002_plan_and_instruments.sql` migrated the
> live database before anyone had dry-run it, unrehearsed, and it survived only because the runner
> fix in `migrate.ts` had landed first (D-089). That ordering was luck dressed as discipline.
>
> This is a standing instruction, not a war story: **confirm nothing is listening on the dev ports
> before the file exists.** `netstat -ano | grep ":8787\|:5173"` is the whole check.

> ### ⚠ Step 3 is not a one-liner, and done naively it destroys every image row
>
> Found while planning phase 2, before writing it — recorded here because the recipe reads as though
> it were a single `ALTER`.
>
> **SQLite cannot `ALTER` a CHECK constraint.** Widening `kind IN (…)` means the twelve-step table
> rebuild: create `cards_new`, copy, `DROP TABLE cards`, rename, recreate `idx_cards_account_day`.
> Two hazards compound in it:
>
> - `DROP TABLE cards` **with `PRAGMA foreign_keys = ON` performs an implicit `DELETE FROM`**, which
>   fires `card_images`' `ON DELETE CASCADE`. Every image row gone, every file on disk orphaned —
>   silently, in a migration that reports success.
> - `PRAGMA foreign_keys` is **a no-op inside a transaction**, and `server/db/migrate.ts` wraps every
>   migration in one. So the migration cannot protect itself; the runner has to.
>
> The fix is SQLite's own documented procedure, applied in `migrate.ts`: foreign keys off *around* the
> run, the pragma **asserted to have taken effect** (§7's rule — a seam that can silently fail needs a
> test of its own), the previous setting restored in a `finally`, and `PRAGMA foreign_key_check`
> afterwards, throwing if it reports anything.
>
> It is also **not avoidable by adding columns instead of a kind**: SQLite cannot add a table-level
> CHECK via `ALTER` either, so any kind-conditional column needs the same rebuild. Prove the hazard in
> a scratch database before writing the migration rather than trusting this paragraph.
>
> ### Spent on day 11b, and here is what it actually cost
>
> The prediction was right in every particular. `migrate.ts` now does it (D-084), the order is
> create-copy-drop-rename (D-085), and the proof is a test rather than a scratch database —
> `migrate-rebuild.integration.test.ts`, written **red against a stub 0002 before the real migration
> had any content in it**, which is the single decision the day turned on. A scratch database proves
> it once; this path gets walked again every time a CHECK constraint changes.
>
> Two things nobody predicted, both worth more than the prediction:
>
> - **Writing the `.sql` file ran it.** A live `pnpm dev` with `node --watch` restarted on save and
>   migrated the real journal — before any dry run, unrehearsed. It survived intact only because the
>   runner fix had landed first. That ordering was luck dressed as discipline, and it is why D-089
>   exists rather than a repaired database.
> - **The rebuild was tested only against empty tables.** `makeTempDb` creates an empty database, so
>   `INSERT INTO cards_new … SELECT … FROM cards` had never copied a row anywhere the suite could
>   see, in any test. `data-integrity-reviewer` found it; §7's rule again, on the one file where a
>   column mismatch costs screenshots. There is now a test that builds a database at the *first*
>   migration, seeds a real journal into it, and applies the real migrations directory.
>
> So the recipe's step 3 is genuinely a one-liner again — for the person who writes the *next* kind.
> It stopped being one for exactly one session.

> ### The recipe was run for real on 11c, and here is the bill
>
> `#plan` is the fifth kind. **Seven files, one of them a colour, and no migration at all** — 0002
> had already widened the `kind` CHECK, so step 3 was paid a session early and cost nothing here:
>
> `shared/card-kinds/types.ts` (one id) · `shared/card-kinds/plan.ts` (new) ·
> `shared/card-kinds/index.ts` (one line) · `client/features/cards/kinds/plan/{Form,View}.tsx`
> (new) · `client/features/cards/kinds/index.ts` (one line) · `client/design/tokens.css`
> (one accent token).
>
> **Nothing under `server/` changed.** No route, no repository, no row schema, no picker, no
> keyboard map, no list rendering. `pnpm test:integration` — 218 tests — passed with no edit,
> which is the sharpest evidence the registry has: the whole data layer did not notice.
>
> Step 5 was also free. `makeCardOfKind` builds a legal row for any kind by reading its payload
> schema, so the fixtures covered the fifth one before it existed.
>
> **What it did cost was test churn, and that is a different number.** Inserting `PLAN` at index 1
> rather than appending renumbers the digits after it, which touched 19 lines of assertions across
> four test files — 8 in `keymap.test.ts` (predicted: ~8), 6 of the 14 digit `press()` calls in
> `e2e/keyboard-and-drafts.spec.ts` (predicted: ~15 — the other 8 press `1` or `2`, which did not
> move), and 5 elsewhere. That is the price of an **ordering choice**, paid once, and it is worth
> keeping separate from the recipe: conflating the two would make SPEC.md §9's second completion
> criterion unmeasurable, which is the one thing this exercise existed to avoid.
>
> The feature — the risk form, the calculator wiring, the read-out, the saved-position line — was
> most of the session. §2 of `PHASE2_PLAN_CARD_SPEC.md` predicted exactly that and said not to
> count it against the hour. It should not be.

### Recipe — adding a field to an existing kind

1. Add it to that kind's Zod schema in `shared/card-kinds/`.
2. Add the column in a new migration, plus its CHECK if it has an invariant.
3. Add it to the repository's row mapper and its integration test.
4. Add the input to that kind's `Form.tsx` and the display to its `View.tsx`.

TypeScript will point at every place that needs touching, because the schema is the source of truth.

---

## 4. Where the derived values live

`server/domain/balance.ts` — pure. Takes an array of result rows and an opening balance, returns the
running balance. It does not know what SQLite is, so its test is a table of integers and a hand-
computed expected value.

Nothing caches a balance. Editing a Result card from three weeks ago corrects every later balance for
free, because no stale copy exists to correct. This is the single decision that removes an entire
class of future bugs, and it costs nothing at this data size.

---

## 5. Media

`server/media/` owns the disk. Filenames are generated UUIDs under `data/media/YYYY/MM/`; the
original name is metadata only and never reaches a path. Every resolved path is checked to remain
inside the media root.

Deletion order is **rows first, then files**: a crash between them leaves an unreferenced file, which
is harmless and sweepable. The reverse leaves a row pointing at nothing, which the user sees as a
broken image.

Thumbnails (~400px WebP) are generated on upload and used in every list view. Originals are opened
only in the viewer. This is why a month with 200 screenshots still scrolls smoothly.

**Built on day 8, and worth knowing before touching any of it:**

- The thumbnail is made **by the browser**, on a canvas, and uploaded beside the original (D-050).
  The server writes what it is given; it does not decode images.
- An upload writes **files first, then the row** — the mirror of the deletion order above, and
  correct for the same reason: on the way in a row must never point at a file that does not exist
  yet. A refused insert unlinks whatever was written before the error leaves the handler.
- Stored files are served by `GET /media/*`, which is therefore **a second dev-proxy prefix**.
  Re-read D-039 before adding a third: every prefix here shadows a client source directory, and
  `client/app/dev-server.test.ts` is the guard that has to grow with the list.
- `width` and `height` come from the client and are the only values that do. They are layout hints;
  nothing derived depends on them. `byte_size` is measured server-side and `mime_type` is checked
  against a four-entry allow-list that is also the sole source of the stored extension (D-051).

---

## 6. Decision log

Three lines each: what, why, what it rules out. Append here whenever a non-obvious choice is made.

> ### ⚠ Before you touch anything with a date on it
>
> **`day` and `occurred_at` are independent. Neither is ever derived from the other.**
>
> `day` is the local calendar date the entry is *filed under*. `occurred_at` is the instant it
> *happened*, carrying its own UTC offset. They legitimately disagree — an entry written at 00:15
> about the New York close belongs on yesterday's tab and still happened after yesterday's 23:30 card.
>
> This has been got wrong **three times, in three different disguises**:
>
> - **D-024** — the documented rationale for banning `toISOString().slice(0,10)` was backwards
> - **D-026** — `occurred_at` compared lexicographically, so a different offset silently reordered the balance
> - **D-045** — the instant dated from the selected day tab, moving a back-filled card ahead of one it followed
>
> Each was invisible in the UI and each mis-numbered the running balance. Treat any code that
> computes one of these from the other as wrong until you have proven otherwise.
>
> *(This banner was added on 2026-09-10 and silently lost during day 8 — see the note under §8.)*

> ### ⚠ Before you store, infer, or default anything a person chose
>
> **Derive what is a function of recorded facts. Record what was a human decision.**
>
> D-003 says derive, don't store — no balance column, no status column — and it is right. The
> balance is a function of the RESULT cards; an open plan is a function of the link. Both are derived.
>
> The rule has an edge, and it has now been crossed **three times in one session**, each time by
> encoding an *absence* as a value the domain accepts — so that every layer below the form received
> something valid and nothing could object:
>
> - **D-097** — "this target is not finished being typed" wore `null` from a lenient parse, and saved as *no target*
> - **D-101** — "he has not described a position" was *inferred* from empty boxes, discarding a chosen `SHORT` and `2.00%`
> - **D-102** — "the balance has not loaded" wore `?? 0`, a real and sizeable wrong number
>
> *Whether he meant to describe a position* is not a function of anything on the row: a half-filled
> form and an abandoned one contain the same bytes. What happened has to be **recorded as it
> happens** (form state, like `targetTouched` and `hasPosition`), and what is missing has to stay
> **missing** — null, a refusal, or a throw for a state that cannot exist — never zero by default.
>
> Two guards hold it now, both from 11c′: `shared/no-absence-as-zero.test.ts` bans `?? 0` / `|| 0` /
> `?? ''` on any domain number (D-108), and `e2e/round-trip.spec.ts` types every field of every kind,
> reloads, and reads the screen back (D-110). Treat any new default on a domain number as wrong until
> you can say what decision it records.

| id | decision | why | rules out |
|---|---|---|---|
| D-001 | Local-only, single user, no auth | one machine, one person; no threat model | cloud sync, sharing, multi-device |
| D-002 | Repositories with hand-written SQL, no ORM | 3 stable tables; integration tests give the same safety without a dependency to migrate | Prisma, Drizzle, TypeORM |
| D-003 | Balance derived, never stored | removes a whole class of stale-cache bugs at zero cost at this size | a `balance_minor` column, cache invalidation |
| D-004 | Images on disk, paths in DB | small DB, backup is a folder copy, files survive the app | BLOB storage |
| D-005 | Card-kind registry | adding a kind touches one folder instead of eight | scattered `switch (kind)` |
| D-006 | Browser first, desktop shell deferred | the frontend is identical either way; Tauri can wrap it later in ~half a day | spending budget on Electron/Tauri now |
| D-007 | Hono + its RPC client | end-to-end types without adding tRPC | tRPC, hand-written API types |
| D-008 | Plain CSS + tokens | no framework upgrade treadmill; tokens *are* the design system | Tailwind, CSS-in-JS |
| D-009 | One root `package.json`, no pnpm workspace | one machine, one developer; a workspace adds a resolution layer and per-package configs to maintain, for an isolation nobody here needs | separately versioned or published client/server packages |
| D-010 | Tests colocated with their source; `unit` and `integration` split by the `.integration.test.ts` filename, not by directory | keeps a card kind's test in the same folder as the kind, so the §3 "one folder" recipe stays true; the split then needs no directory discipline to hold | a top-level `tests/` tree mirroring the source |
| D-011 | The `switch (kind)` ban as ESLint `no-restricted-syntax` selectors, not a custom plugin | six selectors cover both operand positions including the Yoda form, with zero dependencies; the sanctioned locations are one `files:` override | a local eslint-plugin package to write, test and maintain |
| D-012 | Explicit `.ts` import extensions (`allowImportingTsExtensions`) | resolution is unambiguous, and the server can later run under `node --experimental-strip-types` without rewriting every import | extensionless imports that depend on bundler resolution |
| D-013 | TypeScript pinned to 5.9 | `typescript-eslint` 8 supports `<6.1.0`; TS 7 installs cleanly but would silently disable type-checked linting | TS 7 until `typescript-eslint` supports it |
| D-014 | `test:e2e` joins `verify` on day 10, `dev` on day 3 — not as day-1 placeholders | a script that reports green while running nothing is worse than a missing one; `--passWithNoTests` is scoped to `test:integration` alone so a vanished unit suite still fails | a no-op e2e step that makes the pipeline look complete before it is |
| D-015 | `CardSchema` enforces the two kind-conditional CHECKs by **reading the registry** — a column belongs to a kind exactly when that kind's payload schema declares it — and `CardKindDefinition.schema` is therefore typed `ZodObject` rather than §3's sketched `ZodTypeAny` | `data-integrity-reviewer` found the row schema accepting a NOTE with a timeframe and money, which the DDL forbids; restating the rule here would have made it a third place to edit, so it is derived instead and a fifth kind needs no edit in `shared/schemas/card.ts` | a hand-written `.superRefine` listing kinds; a row schema that disagrees with the DDL |
| D-016 | `server/` imports `shared/` by relative path; the `@shared/*` alias is for client code only | Node's native type stripping has no path mapping, so the server runs under plain `node server/….ts` with no resolver — `pnpm db:reset` already does | `tsx`/`ts-node` as a runtime dependency for the server |
| D-017 | Repository create/update take the `id` and the `created_at`/`updated_at` instants as arguments | no ambient clock or id generator in the data layer, so every integration test is deterministic without a mock and the impurity stays at the edge | `Date.now()` / `randomUUID()` called inside repositories |
| D-018 | The RESULT money `CHECK` gained explicit `IS NOT NULL` tests, deviating from the literal DDL in `SPEC.md` §3 | a `CHECK` rejects a row only when it evaluates to FALSE, and `NULL >= 0` is NULL — so `SPEC.md`'s version silently ACCEPTED a RESULT card with NULL money columns. Caught by acceptance test 4 | trusting a comparison operator to imply NOT NULL inside three-valued logic |
| D-019 | Rows are parsed back through the shared Zod schemas on every read | this is what replaces an ORM's column safety (D-002): a renamed or dropped column turns the integration suite red at once, and DDL/schema agreement is proven rather than assumed | hand-written row interfaces that drift from the DDL |
| D-020 | Updates read the current row, merge the patch, validate the WHOLE row, then write | cross-field rules (the kind-conditional columns) cannot be checked against a patch alone, so a partial update can never assemble a row the schema would reject | per-field validation that misses cross-field invariants |
| D-021 | The `schema_migrations` bookkeeping SQL lives in `server/db/migrate.ts`, not in a repository | it is schema infrastructure, not data access; "no SQL outside `server/repository/`" is about the domain's queries | a migrations "repository" that exists only to satisfy the letter of the rule |
| D-022 | `parseMoneyToMinor`, `formatMinor`, `localDay` and `nowIsoWithOffset` live in `shared/`, not `server/domain/` as §1 sketched | the **client** is the side that needs them — the form where a person types `125.50`, the display that renders it back, the auto-filled time on a new card (UX rule 3). Leaving them server-side means the client grows a second copy, and two money parsers is the exact defect the rule exists to prevent. The working rule: `shared/` = pure functions BOTH sides need; `server/domain/` = pure functions only the server needs | a duplicate money parser or date helper on the client |
| D-023 | `hono` + `@hono/node-server` + `@hono/zod-validator` | D-007 chose Hono for end-to-end types; the node-server adapter is how it runs under Node, and the validator is what makes request *inputs* typed as well as responses — without it `hc()` types half the contract. All three validate against schemas that already exist rather than introducing rules | tRPC, hand-written API types, a hand-rolled body validator per route |
| D-024 | The documented reason for banning `toISOString().slice(0,10)` was **backwards** and is corrected in four places | Tehran is UTC+3:30, *ahead* of UTC, so the UTC date is the same or EARLIER — never later. The failing entry is the one written between midnight and 03:30 local, filed under yesterday, which is exactly when the New York close gets journalled. The old wording ("every evening entry under tomorrow") would have sent a future reader hunting the wrong bug | trusting a rule's stated rationale without checking its direction |
| D-025 | `app.onError` maps `ZodError` and `SQLITE_CONSTRAINT*` to **400**, everything else to 500 | both are deliberate refusals by layers doing their job — the kind-conditional row rules and the DB constraints. Without the mapping, a person putting a profit on a Note saw a 500 and an app that looked broken. Unrecognised errors keep their 500 so real faults stay loud | a catch-all that turns genuine server faults into 400s |
| D-026 | Cards are ordered by the **instant**, not by the text of `occurred_at` — `Date.parse` in the comparator, `unixepoch(occurred_at, 'subsec')` in SQL | `occurred_at` carries a UTC offset and is user-editable, so two cards can hold different offsets; compared as strings, `2026-09-10T00:15+04:30` (19:45Z) sorts *after* `2026-09-09T23:45+03:30` (20:15Z) although it happened first, silently mis-numbering the running balance beside each card. Found by `data-integrity-reviewer` on day 3 | lexicographic date comparison anywhere; a second hand-written comparator (`balance.ts` now imports the one in `ordering.ts`) |
| D-027 | `sort_index` is server-owned: absent from `UpdateCardInputSchema`, and a card that changes `day` is re-indexed to the end of the new day in the PATCH route | `SPEC.md` §5 requires a moved card to "re-index at the end"; without it the card kept the index it held in its old day and collided with whatever already sat there. The re-index lives in the route because `nextSortIndex` is domain and a repository may not call upward | a client choosing its own position; a moved card colliding with an existing one |
| D-028 | React 19 + Vite, with `tsconfig.client.json` separate from the root config | the root config has **no DOM lib**, so server code that reaches for `document` fails to compile — that is the half of the split that breaks at runtime. The client config carries node types only because it type-imports the Hono app for `AppType` | a single config where the server can quietly use browser globals |
| D-029 | `concurrently` (dev only) so `pnpm dev` runs the API and the client together | `CLAUDE.md`'s Commands section specifies `pnpm dev # server + client`; `&` is not portable in an npm script on Windows | a shell-specific dev script, or two terminals by hand |
| D-030 | Vazirmatn self-hosted — three `.woff2` weights committed (~150 KB) | the app is local-only, so a Google Fonts link is a broken font with no network. One face covers Persian and Latin with harmonised shapes and Latin numerals by default, which is what UX rule 5 asks for | a CDN font link; a second face for Persian; mismatched Persian/Latin rendering |
| D-031 | Design direction **"night ledger"**: warm ink ground, dense rows, and profit/loss as the ONLY saturated colours in the app | chosen by the owner from three options. The neutrals are brown-shifted rather than the near-black-plus-acid-accent every dark UI defaults to, and restricting saturation to money makes the eye land on it without any extra emphasis | colour-coding the four kinds loudly; decorative accent colour anywhere |
| D-032 | The balance rail reprints **only where the balance changed** | it is the signature of the design and it makes D-003 visible: the number appears exactly where a Result card moved it, the way a bank statement reads, rather than being repeated on every row as if it were stored | a balance column repeated per row |
| D-033 | `Dialog` wraps the **native `<dialog>`** element | focus trapping, `Esc`, an inert background and the top layer come for free, and three of those are invisible until someone tries the app by keyboard | a hand-rolled modal, a focus-trap dependency |
| D-034 | Two pure-Node guard tests for the design system, and **no component-test layer** | `ARCHITECTURE.md` §7 has three layers and none is component-level; adding jsdom + Testing Library would be a fourth layer and two dependencies. The two tests catch what actually breaks: a card kind whose accent resolves to no colour, and text that slips below WCAG AA | jsdom, Testing Library, snapshot tests of markup |
| D-035 | A ~60-line **hash router**, not React Router | three routes exist in the whole app, and hash routing needs no SPA-fallback config in dev, preview or a built bundle — for a local app with no route-aware web server that is the difference between working and 404ing on reload. Parsing is pure and unit-tested; the subscription is `useSyncExternalStore` over `hashchange`, the platform's own primitive. **The line: if it grows a `<Link>`, active-route matching or a loader pattern, it is becoming React Router badly — take the dependency instead** | React Router and its loader/action model, which this app would never use |
| D-036 | `useResource` does fetch + abort and **nothing cache-shaped** | a cache is where a hand-rolled data layer quietly becomes the state manager `SPEC.md` §2 rules out. What it does solve is staleness: each run aborts the previous one and ignores its own result if superseded, so clicking through months faster than the API answers cannot let an old response overwrite a new one — invisible on a fast local machine, obvious the first time it is not | SWR/React Query; a hand-rolled store with keys and invalidation |
| D-037 | `formatMinorForInput` added beside `formatMinor` | seeding an edit form with the *display* formatter's output (`10,000.00`) would make a saved-then-reopened account fail to save, because `parseMoneyToMinor` rejects the grouping. The two are different jobs; a test asserts the input form round-trips and that the display form does not | a form that silently corrupts money on the second save; `toFixed` on a `_minor` value |
| D-038 | Day tabs render **every calendar day**, not only days with entries | in a journal the gaps are information — they are the days he did not log. Days with cards are bright with a count, empty days recede but stay selectable, and "today" is marked with a rule rather than a colour so that selection, written/blank and today can coexist without cancelling each other | a tab strip that hides the days nothing was written on |
| D-039 | The typed RPC client lives at `client/app/rpc.ts`, and **no client source may sit under a path the dev proxy swallows** | Vite serves a module at its path under the client root, so `client/api/client.ts` was requested as `/api/client.ts` — which the `/api` proxy forwarded to a backend with no such route. Blank page, one 404, and nothing else caught it: it typechecked, it linted, all 403 tests passed, and a production build hid it because the import is inlined. A guard test now reads the proxy prefixes out of `vite.config.ts` and fails if any client path collides | a `client/api/` folder; any future proxy prefix shadowing a source directory |
| D-040 | Each kind's `View` renders its **own** `CardShell` — the ~4 duplicated lines stay | what goes in the shell's slots *is* the kind-specific knowledge: Analysis and Trade put a timeframe in `meta`, Result puts money in `amount` and the balance in the rail, Note fills neither. A shared "compute the slots" wrapper would have to inspect `card.kind` to decide the mapping, which is registry leakage (rule 7) bought for twelve saved lines | a central slot-mapping helper that knows the kinds |
| D-041 | `clockTime` reads the clock off the `occurred_at` **string**, not through `Date`/`Intl` | the string records a local moment *with* its offset, so its digits are the time he actually wrote. `Intl.DateTimeFormat` would re-render it in the machine's current zone, and a card written at 23:30 in Tehran and reopened elsewhere would read a time that never happened to him — on a row filed under a day that says otherwise. A deliberate deviation from the "use Intl for dates" guideline; ordering still uses real instants (D-026) | `Intl.DateTimeFormat` for card times; 12-hour display |
| D-042 | A minimal Playwright **smoke test**, pulled forward from day 10, run by `pnpm test:smoke` and deliberately **not** in `pnpm verify` | the day-5 white page passed typecheck, lint, 403 tests and a clean production build, because none of them opens a browser — and days 6–9 are all UI. One assertion (the app mounts, the console is clean) closes that blind spot. It stays out of `verify` until day 10 adds the four real flows, because D-014 says a pipeline step that reports green while running almost nothing is worse than a missing one | a partial e2e step in `verify` that looks like coverage; a page-object framework before there are flows to share it |
| D-043 | The day-4 specimen page is deleted | it existed so "nothing invented after today" was checkable on day 4, and day 5 replaced it as planned. Left on disk it was unreferenced code that named card kinds outside the registry — the one violation of day 6's own rule, and the kind of dead file that rots because nothing tests it | a design reference page nothing renders and nothing verifies |
| D-044 | The card form has a **date field and a separate time field**, and `occurred_at` is reassembled by `composeOccurredAt` — never an `<input type="datetime-local">` | that control's value carries no offset at all, so saving one either drops the offset or re-derives it by pushing the value through `Date`, which re-renders the moment in the machine's current zone — exactly what D-041 forbids. Reassembling keeps the offset the card already had, and keeps the stored *second* whenever the clock digits are untouched, so editing a body cannot move an instant that ordering (D-026) and the balance rail depend on | `datetime-local` anywhere; an edit that silently shifts a card's position in its day |
| D-045 | `day` and `occurred_at` stay **independent**: the day field re-files a card, and only the clock digits of its instant are editable — an existing card's instant keeps its own date | the first cut dated the instant from the day tab, "so they cannot disagree". `data-integrity-reviewer` showed that is the New York close bug wearing a different hat: an entry written at 00:15 about yesterday's close belongs on yesterday's tab and still happened *after* yesterday's 23:30 card. Dating it from the tab moved it ahead of that card and silently reordered the balance printed beside both. The server already had the right model — a day-only patch leaves `occurred_at` alone (D-020), and an integration test says so; the client now matches it. The first fix left the instant's *date* write-once, which the same review flagged; **closed the same day by D-049** rather than deferred | a re-file that restates when something happened; a client that contradicts the merge semantics its own server is tested on |
| D-046 | Each kind's `Form` builds and validates **its own** payload, against its own registry schema (`fieldErrors` over `definition.schema`) | writing asks "which kind?" three times where reading asked once — to offer the choice, to pick the form, to build the payload. The registry answers all three: the picker iterates `CARD_KIND_LIST`, the dialog reads `getCardKindUi(kind).Form`, and the payload never leaves the kind's own folder. Validation messages come from the schemas that already define the columns (D-015), so the forms are not a third copy of rules the row schema and the DDL both hold | a central payload builder or field-list helper that inspects `card.kind`; validation written twice |
| D-047 | `CardFormFrame` owns the columns every card has; each `Form` composes it, exactly as each `View` composes `CardShell` | the same reasoning as D-040 one level up: what goes *in* the frame is the kind-specific knowledge, and a frame that computed its own fields would have to ask what kind it was holding. The frame takes a `buildPayload` callback instead, so it never learns | a form shell that reads a field list off the kind |
| D-048 | `GET /api/cards/:id/counts` and `countImagesByCard` ship on day 7, reporting a number that is **zero for every card** until day 8 | the delete confirmation must state true child counts (SPEC.md §5). A hardcoded "0" would be correct today and wrong the day images land, with nothing failing to say so — the retrofit that gets forgotten. `scope-warden` ruled the other way, arguing the count belongs with the feature that makes it non-zero; overruled by the owner. The repository already had `createCardImage` and image fixtures from day 2, so the integration test manufactures nothing that does not exist | a confirmation whose sentence quietly goes wrong when a feature lands; a hardcoded child count |
| D-049 | `composeOccurredAt` takes the **instant's own date**, not the journal day, and the form grows a "Happened on" field on edit; `CardList` shows the instant's date on any row where it differs from the tab | D-045's first fix stopped the instant moving on its own, but left it uncorrectable: the date was write-once and `CardShell` showed only `HH:MM`, so a card created on the wrong tab sat in the wrong place in the running balance forever, invisibly. Two changes close it. The field makes it repairable. Removing the journal day from the function's *parameters* makes the defect class unwritable here — `SPEC.md` now records deriving one of the pair from the other as three separate bugs (D-024, D-026, D-045), and a rule broken three times will not be held by care. The old version was correct because of a conditional that had to be reasoned about; this one is correct because the filing day is out of scope | a precedence rule between `day` and `previous` re-argued on every edit; a mis-dated instant that nothing displays and nothing can fix |
| D-050 | Thumbnails are generated **client-side on a canvas** (`createImageBitmap` → WebP at 400px), not by `sharp` on the server | the browser has already decoded the image the moment it arrives, and paste, drop and the picker all hand over the same `File`, so one path covers all three and the source `width`/`height` come back for free — which is exactly what the two columns §5 requires to be populated need. `sharp`'s real advantage is not trusting the browser, and D-001 (one user, one machine, no network) is the decision that says the browser *is* the user; what it would cost is a native binary to carry across Node upgrades for as long as this app lives, against D-008's whole reason for existing. The server still measures `byte_size` from the bytes it received | `sharp` and its platform binaries; a second code path for a file dragged from Explorer |
| D-051 | A magic-byte MIME sniff was **cut**; the declared type is checked against a four-entry allow-list, which is also the only source of the stored extension | `scope-warden` caught D-050 arguing that "does not trust the browser" has no purchase under D-001 to reject `sharp`, then two paragraphs later declining to trust `file.type` — the same boundary drawn twice, once each way. Byte-sniffing defends against a hostile upload, which is the threat model D-001 rules out. The allow-list refuses the same files for a fraction of the code, and mapping the extension from it (never from the filename) is what keeps user text out of a path. The ~0.4h went into asserting both refusals through the real route, which is now the only place they are proven | a byte parser and its tests; an extension derived from `original_name` |
| D-052 | The image affordance is gated on `definition.hasImages` in **exactly two places** — `CardFormFrame` on the write side, `CardList` on the read side — and `CardShell` gains a `media` slot each `View` places | the mirror of D-040/D-047 one level up: what goes *in* the slot is kind-specific, whether a kind has a slot at all is a registry field. Neither gate names a kind, no `Form` changed beyond forwarding a prop, and each `View` gained one line. A fifth kind declares one boolean. The owner was asked whether Result should keep images — the registry had `hasImages: true` on all four, against a brief that named only three — and ruled to keep them | a hardcoded list of three kinds in the form; a shell that inspects `card.kind` to decide whether to draw pictures |
| D-053 | The paste listener lives on the **`<form>`**, not on the image box; the drop listener stays on the box | found in a browser, not by a test. A paste arrives at whatever holds the caret — the body textarea, because he types the note and *then* pastes the chart — and events bubble **up**, so a listener on the box below the fields never sees it. The headline feature of the whole app did nothing in the one flow it exists for, while every unit and integration test was green. A drop is different: it lands where the pointer is, so it belongs on the box. `imageFilesFrom` is its own module because two non-nested elements need it | a paste handler co-located with the visual affordance, which is the arrangement that reads correctly and does not work |
| D-054 | The staged image list is **one array describing the desired final state**, mixing kept rows and pending files, committed after the card saves via an `attachImages` callback the frame hands to its caller | an upload needs a card id and a new card has none until its row exists, so images cannot ride along with the save. Making the *caller* run the callback is what keeps `onSaved` — which closes the dialog — after both writes: an image failure leaves the dialog open with the strip and the text intact (UX rule 4), where running it inside the frame would have closed over a card that saved and screenshots that did not. One list rather than two also means nothing anywhere branches on create-versus-edit | a create path and an edit path for images; a dialog that closes on a half-finished save |
| D-055 | `DATA_ROOT` honours `HAMRAH_DATA_ROOT`, and Playwright sets it to `data-e2e/` with `reuseExistingServer: false` | day 8's e2e specs **write** where day 7's smoke test only read, and against the default path every `pnpm test:smoke` leaves junk accounts in his actual journal — it did, six of them, before this existed. Reuse is off for the same reason: a `pnpm dev` already on 5173 points at the real `data/`. Deliberately a test seam and not an "environments" mechanism; there is one user on one machine (D-001) and the default is the real thing | e2e tests that pollute the journal they are testing; a `NODE_ENV`-style config layer |
| D-056 | `e2e/` moves to its own `tsconfig.e2e.json` **with** the DOM lib, leaving `server/` without it | not a hole in D-028 — it is why D-028 draws the line where it does. A `page.evaluate()` body genuinely runs in a browser, so `document` and `ClipboardEvent` are the right names to have there, and day 8's paste spec cannot be written without them. The split that matters is unchanged: server code reaching for `document` still fails to compile, because this config covers `e2e/` alone | `any` casts inside evaluate bodies; giving the server config a DOM lib to make one directory compile |
| D-057 | A save is made **resumable**: the dialog remembers the card it already created, `commitImages` reports each upload as it lands so a retry sends only what is outstanding, and `DELETE /api/images/:id` treats a 404 as success | `data-integrity-reviewer` found the SEVERE case. A save is one card write plus N uploads over N+1 requests and nothing spans them, so a failure part way leaves real work done. The dialog stays open on that failure *on purpose* — UX rule 4, nothing typed or pasted is lost — which means the next thing that happens is **Save again**, and the second press took the `card === undefined` branch a second time: a duplicate card, the already-uploaded screenshot sent again, and the first row left in the day as a phantom with an orphaned file behind it (SPEC.md §5). The feature and the defect arrived together — retry was only reachable *because* the dialog stays open. An e2e test fails the 401st card into existence if any of the three is removed | a retry that duplicates what already succeeded; a "just disable the button" fix that would have left the orphan unreachable instead of impossible |
| D-058 | Closing the dialog after a create whose images failed **refreshes the day** rather than cancelling or rolling back | the card exists by then. Deleting it would be the other way to avoid a surprise row and is worse: it silently throws away the text he typed, in a dialog he is closing because the *screenshots* would not attach. Refreshing shows him the card that is really there, with whatever images did land, instead of letting it appear unannounced on his next visit | a compensating delete that loses an entry; a row that materialises later with no explanation |
| D-059 | `server/main.ts` prints the active `DATA_ROOT`, and flags it when `HAMRAH_DATA_ROOT` is set | the same review's MODERATE. D-055's env seam fails the other way too: a shell with the variable left over from a debugging session sends a normal `pnpm dev` to a scratch database, and a journal with no cards in it looks exactly like a new one — so a day's entries go somewhere he never looks, silently. One printed line is the whole mitigation | a data root that can only be discovered by reading the source |
| D-060 | E2E assertions use `ol li img` for the day list and `form img` for the staged strip — never a bare `li img` — and wait for `getByRole('dialog')` to be hidden after every save | `ImageStrip` draws previews in a `<ul><li>` and `CardList` draws the day in an `<ol>`, so `li img` matches both. Asserting on it straight after Save passed *instantly* against the form's own copy while the dialog was still open and the POST still in flight; the test then reloaded, aborted the upload, and the screenshot never reached the server. It presented as a data-loss bug in the app, was reproducible only when the specs ran in a particular order, and cost an hour. The dialog closes only after `onSaved`, which runs only after the images commit — so waiting on it is the honest synchronisation point | an assertion that passes against the form it is supposed to be testing the result of; a reload that races an in-flight write |
| D-061 | The balance query reads `affectsBalance` off the registry — `kind IN (?, …)` built at module load from `CARD_KIND_LIST` — and `listResultCards` is renamed `listBalanceAffectingCards` | the SQL had spelled `kind = 'RESULT'` since **day 3**, on the balance path, restating a fact `CardKindDefinition` already owns. The rename matters as much as the query: the old name baked the answer into the API surface, so all four call sites restated it too. SQLite accepts an empty `IN ()` and evaluates it false, so a registry with no balance-affecting kind degrades to "no rows" rather than a syntax error — non-obvious, load-bearing, and pinned by an integration test the way D-018 pinned three-valued `CHECK` logic | a fifth kind with `affectsBalance: true` needing a repository change; SPEC.md §9's "one folder plus one migration" being false, which it was |
| D-062 | The kind-literal guard walks the **TypeScript AST** (`ts.createSourceFile`) rather than grepping text, across `client/ server/ shared/` | `shared/schemas/card.ts` quotes the kinds inside a doc comment that reproduces the DDL — legitimate prose. A regex flags it, and the only ways out are rewording correct documentation or adding a suppression, both of which teach the next person that this guard is something to work around. The AST has no comments in it by construction, and it caught the literal where it actually hid: inside a template string building SQL. `typescript` is already a devDependency (D-013). `data-integrity-reviewer` then probed it and found `/RESULT/` escaping — a `RegularExpressionLiteral` is its own node kind — which is now covered, with the four residual gaps (concatenation, unquoted keys, case, char arithmetic) named in the file rather than left implicit | a guard that argues with prose and gets suppressed; a guard whose docstring claims more than it delivers |
| D-063 | `affectsBalance: true` must declare both money columns — a registry guard test, not a type | D-061 made the query read the flag, which opened a gap the hardcoded version could not have: a fifth kind flagged `affectsBalance` but not declaring `profit_minor`/`loss_minor` would be *selected* by the query, forced NULL by the kind-conditional `CHECK`, and then move the balance by exactly zero. No error, no failing test, just money quietly missing from the one number the app exists to get right. The reviewer confirmed a test is the right layer: the relationship is between a boolean field and two schema keys, which TypeScript cannot express, and a runtime assertion would be the same check moved into production code for no gain | a flag that means less than it says; the converse too — a kind carrying money it never moves |
| D-064 | The keyboard digits are derived from each kind's index in `CARD_KIND_LIST`; `N` moves focus to the picker rather than opening anything | §3's recipe said "add the kind to the keyboard-shortcut map (`5`)" — a step that fails *silently* when forgotten, since the kind is simply unreachable by keyboard and nothing says why. Deriving it deletes the step. `N` is the interesting half: UX rule 2 names it, but this app has no "New card" stage to open — `NewCardBar` **is** the picker, one click per kind — so a key that invented one would add back the keystroke that bar exists to remove. It focuses the bar instead, and each button renders its digit, so the key that is easy to remember teaches the keys that are fast. Only the first nine get a digit; a tenth kind has no single keypress and the map says so rather than emitting `"10"` | a keyboard map a fifth kind has to be added to; a modal picker step on the fast path |
| D-065 | Drafts hold **text and field values only**, keyed by account + opening day + card id (or kind), and the form states what could not come back with them | staged screenshots are `File` objects: they do not survive `JSON.stringify` and have no business in `localStorage` at screenshot sizes. So the draft records the *count* of pending images and the notice says "One screenshot was not saved with this draft — paste it again." Restoring the words of an entry he had already pasted three charts into, silently, is worse than restoring nothing — he does not find out until after saving, by which time the clipboard has moved on. Three more things are load-bearing: the kind's own fields travel as **raw strings as typed** (`"125.5"`, never `12550`) because restoring a *parsed* money value is D-037 one level up; a draft whose `cardUpdatedAt` disagrees with the card is **offered, not applied**, so it can never overwrite newer server state; and a fingerprint against the untouched form means an opened-and-abandoned dialog leaves nothing behind | a draft that silently drops screenshots; a draft that reverts a newer edit; reading `localStorage` anywhere but the form that wrote it, which is SPEC.md §2's state manager arriving through a side door |
| D-066 | `dir="auto"` resolves on the **first strong directional character**, so it goes on a span wrapping *only* the user's text — and `Dialog.title` became a `ReactNode` to make that possible | the limit is not fixable with a different attribute value, and it has to be written down before it is rediscovered: a note beginning `XAUUSD روند صعودی…` renders left-to-right, because `X` is the first strong character. **Accepted.** What was fixed is the two places the attribute was *inert*: `Edit {account.name}` resolved against the `E` of "Edit", and the account meta row against the `D` of `DEMO` — both counted as done by a grep for `dir=`, which is worse than missing. `Delete ${accountName}?` could not be fixed at all while `title` was a string: a template has no element to hang the attribute on. Image alt text went the other way — the accessible name moved to the link, so the thumbnail is `alt=""` and the user's filename stops being read out as digit soup | a container `dir="auto"` that a hardcoded English word has already decided; a per-card direction override, which would be a stored column and a feature SPEC.md §2 refuses |
| D-067 | Dropping a non-image file used to **navigate the browser away**, destroying the unsaved card — `preventDefault()` now runs first in `handleDrop`, unconditionally | `onDragOver` already claims every file drag, so the drop always lands in the handler; the handler returned early when nothing was an image, *before* cancelling, and the browser's default action for a dropped file is to open it. One mis-aimed drag replaced the page and took the text and every screenshot pasted into it. Found by the `web-design-guidelines` pass, not by a test — nothing in the suite drives a real drag — and it is exactly the data loss UX rule 4 forbids. The same sweep closed the silent half: paste, drop and the picker now all filter through `imageFilesFrom` and say so out loud when nothing survives, where before a wrong file did visibly nothing at all | a drop target that cancels the default only on its happy path; an `accept=` attribute mistaken for a filter |
| D-068 | `Dialog` takes an explicit `dismiss` variant, and restores focus to whatever opened it | two defects, one component. Every caller *unmounts* the dialog rather than closing it, and an open `<dialog>` removed from the DOM restores focus to nothing — so saving or cancelling a card left the keyboard user at `<body>`, with the toolbar, the month nav and 31 day tabs to get back through. And backdrop-click-to-close was unconditional: a stray click beside the card form discarded the note *and* the pasted screenshots, which the draft cannot rescue (D-065). `dismiss="explicit"` for the form, `backdrop` for the confirmations — a variant rather than `dismissible={false}`, which would not say which way out it removed | a modal that loses the user's place every time it closes; one mis-aimed click costing an entry |
| D-069 | `--text-faint` splits off from `--text-disabled` | one token was doing two jobs and only one of them is exempt from the contrast rules. A *disabled control* may be quiet — WCAG excludes it, and looking unavailable is the point. Recessive-but-readable text is not, and three things wearing the token were that: the blank day tabs (interactive buttons), the money-format placeholder, and `.dateNote`. All measured 3.3:1 or worse. The placeholder is the sharp one — `10000.00` exists to *demonstrate the format the parser requires* and was the least readable text in the app. `.dateNote` matters for a different reason: it is the mark that a card's instant disagrees with its tab, and the whole D-045/D-049 class exists because that was invisible | a contrast fix that dims disabled controls too; `.today` losing to `.selected`, which it did, on the one day it is always both |
| D-070 | The e2e run takes its **own API port** (`PORT=8799`), Vite's proxy target reads `PORT`, and `server/main.ts` **exits on `EADDRINUSE`** instead of letting someone else answer | D-055 gave the tests their own data root and `reuseExistingServer: false`, and it was not enough: that flag checks only the `url` Playwright waits on — **Vite**, on 5173, where `strictPort` also makes a clash loud. The API is a second process on a second port and nothing watched it. A stale `node --watch server/main.ts` from an earlier `pnpm dev` still held 8787 pointed at the real `data/`; the test run's own API could not bind and died quietly, `concurrently` kept Vite alive, and the `/api` proxy forwarded every write to the old server. **71 accounts went into the real journal** — and every spec passed the whole time, because a working server was answering; it was simply the wrong one. Same class as D-059 in the other direction: there the data root was wrong and invisible, here the *server* was. Both answered the same way — say which one you are, and refuse to guess | a test seam that protects the database but not the route to it; a server that cedes its port silently; "the specs pass" being taken as evidence of which database they hit |
| D-071 | The backup reads rows **through the open connection** and never touches `hamrah.db` as a file | the journal runs in WAL mode, and committed data sits in `hamrah.db-wal` until a checkpoint SQLite is under no obligation to perform. On 2026-09-12 the real journal was `hamrah.db` 45 KB last written on the 10th beside a `-wal` of 1.34 MB last written on the 12th, **holding 68 of the 69 accounts** — so opening the database file alone showed one account and two days of nothing. A file-copy backup would have been silently, catastrophically stale, and "silently" is the whole problem: the copy is a valid database, it opens, it reports no error. The two correct answers are `PRAGMA wal_checkpoint(TRUNCATE)` before copying, or not reading the file at all; reading rows through the connection is immune **by construction** rather than by remembering a pragma, and a forgotten checkpoint would be invisible until a restore, which is the one moment nobody can afford to discover it. An integration test copies `test.db` on its own and proves the row is not in it | a file-copy backup; a checkpoint step that can be forgotten; SQLite's `.backup()` and the "is this snapshot current?" question it reopens |
| D-072 | A backup is a **folder** — `journal.json` beside a `media/` subtree — not a file | `SPEC.md` §2 says JSON, and JSON cannot hold image bytes. The alternative is a JSON file referencing images it does not carry, which restores cleanly, renders broken pictures, and **looks like it worked** — worse than no backup, and the exact failure §5's "a row must never point at a file that does not exist" forbids on the way in as much as on the way out. `scope-warden` was asked whether the folder was creep over "JSON backup and restore" and ruled it required rather than optional. No zip: Node 22 has no archiver and a dependency needs a line here saying what it replaced; a directory also has the property that a person can open it in Explorer and see their screenshots | a rows-only backup that restores broken images; an archiver dependency |
| D-073 | **Three rotating backups**, written temp-then-renamed, with no listing endpoint and no picker | two rulings pulling opposite ways, and both are recorded because the disagreement is the useful part. `scope-warden` ruled **one** overwriting slot: `SPEC.md` §2 says "backup and restore", not backup history, and a browse-and-pick UI is a second feature riding in on the first one's name. The owner overruled the *depth* on a data-loss ground the ruling had identified but not weighed — with one slot, pressing "Back up now" **after** noticing a mistake destroys the last good backup, and `CLAUDE.md` priority 2 outranks priority 4. So the cut stands and only the number moved: no list route, no `:id`, restore always takes the newest. The atomic rename is separate and not negotiable — a crash or a full disk part way through a write must never leave a half backup sitting where a good one was, which is the worst failure this feature has | a backup manager; a failed write destroying the backup it was replacing; a single slot that one more press can empty |
| D-074 | Restore is **replace**: the whole journal, in one transaction, validated completely before anything is touched, behind a confirmation stating true counts on both sides — and it snapshots what it is about to destroy | the three available semantics are not equal. **Merge** must decide what an id collision means, and every answer is a guess about intent that writes a journal which is neither the backup nor what was there. **Refuse-if-non-empty** is safe and useless: the situation that sends someone to a restore is almost never an empty database, it is a database with the wrong things in it, so a restore that only works when it is not needed is a feature-shaped nothing. **Replace** is the one that can be stated honestly — and it is the most destructive action in the app, more so than deleting an account because it takes everything, so it gets the §5 rule-6 treatment twice over: real counts for what goes and what returns, and a pre-restore snapshot (`scope-warden`'s, ordered on the grounds that "this cannot be undone" is a sentence this app should not have to write). Validation covers the schema, the internal references **and** every media file being present in the folder; one missing screenshot refuses the whole restore untouched | merge and its collision guesses; a restore that only runs on an empty journal; "are you sure?" standing in for a count |
| D-075 | The post-restore sweep unlinks `oldPaths − newPaths`, never "the old files" | restoring a backup of the current state is not an edge case — it is *the* case, what undoing a mistake made since the last backup looks like — and there the old and new path sets overlap almost entirely. Unlinking the old set wholesale would delete the very files the restore had just copied in, leaving every restored row pointing at nothing: a restore that reports success and destroys the screenshots, which is precisely what this feature exists to prevent. The same subtraction runs in the failure path (`copied − oldPaths`), so a part-way failure removes only what it introduced and keeps what the surviving journal still needs. `data-integrity-reviewer` confirmed both directions and noted that **no test exercised the failure path** — true, and now one does, by failing the second copy into the media root | a sweep that deletes what it just wrote; a cleanup that orphans the journal it was protecting |
| D-076 | `GET /api/health` returns the **resolved** data root, and the e2e suite asserts it in a setup project every spec depends on | four bugs now share one root: **the harness's assumption about what it was talking to was never itself verified** (D-039, D-053, D-060, D-070). All four were found by a person looking at a browser or at the data; none by the suite, because the suite never asked. D-070 is the sharpest — a stale server on the API port sent 71 test accounts into the real journal while every spec passed — and this one assertion would have caught it on run one. Three details are load-bearing: it is a **setup project**, not `globalSetup`, whose ordering against `webServer` is version-dependent and which cannot assume a live server; it goes through `baseURL` so the request follows the **Vite proxy**, the hop that was actually wrong; and it reports resolved paths plus the **pid**, because when two servers fight over a port the port cannot tell them apart and the pid can. Proven by pointing it at the wrong root: 1 failed, **17 did not run** | a suite that proves only that *something* answered; a green run taken as evidence of which database it hit |
| D-077 | `--border-control` and `--border-control-hover`, split from `--border`/`--border-strong` | `--border` on `--bg-raised` is **1.22:1**, and the fill does not rescue it either (1.14:1), so every text input in a card dialog had no visible edge until it was hovered — on the form he uses every day. The pair is the trap, and it is why this is a decision rather than a token: `--border-strong` was the control's hover step back when its resting edge was `--border`, and the new resting value is **lighter** than `--border-strong`, so reusing it would have made the border go *darker* on hover — a fix for the resting state that silently inverts the interactive one. A contrast floor alone would have passed that, so the guard test asserts the 3:1 minimum **and** the direction of the step | a control with no edge until hover; a hover state that dims what it should brighten; a contrast test blind to a backwards transition |
| D-078 | The risk calculator and the price parser live in **`shared/`** (`shared/risk.ts`, `shared/price.ts`), not `server/domain/risk.ts` as `PHASE2_PLAN_CARD_SPEC.md` §5 states | §5 was written before Part 2 §11, which requires the form to show risk and R:R **as he types** — so the browser is a consumer, and D-022 already settles what that means: `shared/` is for pure functions *both* sides need. Left server-side, the client grows a second copy, and two position-size calculators is a worse version of the two-money-parsers defect D-022 exists to prevent. `scope-warden` ruled this a correction rather than drift. The cross-field recomputation (Part 2 §11) went the other way, to `client/features/cards/risk/`, because only the form needs it | a duplicate calculator on the client; `server/domain/` as the default home for anything pure |
| D-079 | The time field is a **text input with a normaliser**, not `<input type="time">` | Part 2 §12 bans AM/PM from every input, and `type="time"` takes its 12-/24-hour display from the **browser's UI locale** — no attribute overrides it, `lang` does not reliably reach it, and on an en-US machine it renders an AM/PM control. What the native control was silently doing for us is the part worth recording: it normalised `9:30` to `09:30`, and without that `composeOccurredAt` assembles `…T9:30:00+03:30`, which `IsoInstantSchema` refuses — so going 24-hour would have turned a single-digit hour into a refused save. `normaliseTimeInput` replaces it and also takes `1430`, which is fewer keystrokes than the control it lost. It runs on blur **and** on submit, because `Ctrl+Enter` saves from inside the body textarea (D-053) and the time field therefore never blurs. **And there is no `pattern` attribute**, which the first cut had: driving the field in a browser showed `7:5` failing the pattern, so Chrome refused with its own *"Please match the requested format"* and our handler never ran — a generic bubble replacing `Enter a time as HH:MM — got "7:5"`. Two refusal paths, the worse one winning; `composeOccurredAt` refuses the same values synchronously and names them, and `required` still covers the empty case | an AM/PM control on the field he fills on every card; a normaliser that guesses — `7:5` comes back untouched, because choosing between 07:05 and 07:50 is writing a time he did not mean; a native validation message that preempts a better one |
| D-080 | The float guard is **written, not extended**, and covers `_minor`, `_scaled`, `_bp` and `_hundredths` in both `snake_case` and `camelCase` | `SPEC.md` §6 and §7 have both asserted "no float arithmetic on `_minor` identifiers" since day 1. It did not exist: only the kind-literal half was ever built (D-062). Ten days of green runs, on the rule that protects the one number the app exists to get right. Three things differ from D-062 deliberately: **tests are scanned**, because §6 requires expected values to be written by hand and a float-computed one is a wrong number defended by a passing assertion; exactly **one file is sanctioned** (`shared/money.test.ts`, which contains `parseFloat` *on purpose* to demonstrate the cent it loses at `1.005`); and it parses with `setParentNodes: true`, because distinguishing `balance_minor / 100` from `Math.trunc(x / 100)` is a question about the parent | a guard the documents claim and nothing provides; a blanket `toFixed` ban, which would have argued with `megabytes()` in `server/http/images.ts` — correct, commented, and not money, and a guard that flags correct code is a guard that gets switched off |
| D-081 | `shared/price.ts` has **one** formatter where `shared/money.ts` needs two | D-037 exists because `formatMinor` groups thousands (`10,000.00`) and `parseMoneyToMinor` then refuses its own output, so a saved account would not save a second time. Here the trap is removed rather than managed: with no grouping there is one function, it round-trips through the parser by construction, and there is no second one to reach for wrongly. A price is read against a chart axis, where grouping is not the convention anyway. The round trip is asserted at every scale, so adding grouping later fails a test rather than a save | a `formatScaledForInput`; the D-037 defect reproduced one module over |
| D-082 | Part 2 §11's two internal contradictions are resolved **in code, with the resolution named**: the first entry edit *seeds* the defaults, later ones *keep distances*; `direction` recomputes nothing; the 2R target is read literally | §11's defaults table says stop is "entry ∓ 1.00" and target "2R from entry" while its edit table says editing entry makes stop and target keep their distances — and both cannot hold when entry is typed into an empty form, because there are no distances yet. So `applyEdit` branches on whether a stop exists. `direction` is absent from the table, so it changes nothing else: silently mirroring two prices because he corrected a dropdown is the form fighting him, and a stop on the wrong side is refused at the schema where he can see it. The 2R target is the uncomfortable one — §11's `stop` row snaps a hand-chosen 3R target back to 2R, which sits awkwardly beside its `target` row — and is implemented literally because the table is specification and 2R is his own written rule, broken on 20 of 25 trades. One constant, `TARGET_R_HUNDREDTHS`, so real use can move it in one line | a form whose recomputation direction is decided per call site; a silent rewrite of prices a person typed; an "obvious" fix to §11 made without recording that §11 said otherwise |
| D-083 | Editing the volume **writes** `risk_pct_bp`, rather than only displaying a different percentage | §11 row 4 says a volume edit recomputes risk % and money, and the write is what makes the rest of the table self-consistent: rows 1 and 2 recompute the volume *to hold* `risk_pct_bp`, so a stale 1.00% left sitting there would silently discard the manual size on his very next entry or stop edit. The stored field is the risk he asked for; the realised risk is derived from the volume and never stored, exactly like the balance (D-003) | a manual lot size thrown away by the next keystroke; two fields that disagree about what risk was intended |
| D-084 | The migration runner turns `PRAGMA foreign_keys` **off around the transaction, not inside the migration** — asserting the pragma took effect, running `PRAGMA foreign_key_check` **inside** the transaction before it commits, and restoring the previous value in a `finally` | §3's ⚠ box predicted this and 11b spent it. `DROP TABLE cards` under `foreign_keys = ON` performs an implicit `DELETE FROM`, firing `card_images`' `ON DELETE CASCADE`: every image row deleted, every file orphaned, in a migration that reports success. The obvious defence is **silently inert** — `PRAGMA foreign_keys` is a no-op inside a transaction and `migrate()` wraps every migration in one, so a `PRAGMA foreign_keys = OFF` written in the `.sql` file would have looked like it worked and done nothing. Two halves are equally load-bearing: reading the pragma back, because a seam that can fail silently needs its own check (§7); and `foreign_key_check`, because enforcement being off means the migration can now create orphans freely, and that check is the only thing that catches one while rollback is still possible. Proven red→green against a stub rebuild before 0002 had any content, which is the order the whole day turned on | a migration that defends itself and cannot; a rebuild that trades a cascade for an orphan; enforcement left off after a throw |
| D-085 | The rebuild order is create `cards_new` → copy → `DROP TABLE cards` → rename. **Never `ALTER TABLE cards RENAME TO cards_old`** | modern SQLite rewrites foreign-key clauses in *other* tables when one is renamed, so `card_images` would be left pointing at `cards_old`. That is a second silent corruption, and unlike the cascade it is permanent — the cascade loses rows that a backup can restore, this one leaves a schema that is quietly wrong. Both `INSERT … SELECT` lists name every column on both sides for the same reason one level down: a positional copy keeps working right up until the day a column order changes, and then puts a body where an instant belongs | `RENAME TO …_old`; `SELECT *` in a table rebuild |
| D-086 | The row schema's new columns carry `.nullable().default(null)`, and `CreateCardInput` becomes `z.input` rather than `z.infer` | `CardRowSchema` is a `strictObject`, so without a default every new key is *required* — and a backup's `journal.json` holds rows written by whatever schema was current when it was taken. The failure mode is the worst one a backup has: the file reached for *because* something went wrong is itself refused, and D-074 validates the whole thing before touching anything. The `z.input` half follows: with defaults, the parser's output has every column present (what the create route wants) and its input has them optional (what a form posting four fields actually sends). The schema's job is to describe the request body, so the input side carries the name | a column added later breaking every backup that predates it; a client type that demands what the server fills in |
| D-087 | `balance_at_plan_minor` is **stored**, computed by the create route, gated on `Object.hasOwn(definition.schema.shape, …)`, and excluded from the UPDATE's SET clause | the one deliberate exception to D-003, and the distinction is exact: D-003 forbids caching a value that is a function of *current* state; this freezes an **input** that was current then. A plan made at $10,000 risking 1% reads 0.83% once the account reaches $12,000 — a figure that was never true and that nobody chose. The gate is a registry read and not a `switch (kind)` in disguise: it is D-015's own rule (a column belongs to a kind exactly when that kind's payload schema declares it), so a fifth kind carrying a position gets it free and one without never pays for the query. Leaving it out of `UPDATE_ASSIGNMENTS` came from `data-integrity-reviewer`: "written once" had lived only in the Zod omit at the HTTP boundary, which is a property of who calls the repository rather than of the repository | a risk percentage that drifts with later P&L; a write-once guarantee that a future caller can step around |
| D-088 | Two cross-column rules — the stop on the losing side, and a scaled price requiring its `symbol` — live in the DDL **and** in `CardSchema.superRefine`, and **neither names a kind** | D-082 said a stop on the wrong side "is refused loudly at the schema"; nothing implemented it, because until 0002 there was no schema to refuse it in. A long stopped out above its entry is not an unusual trade, it is two numbers reversed — and `stopDistanceScaled` takes an absolute value, so the lot size, the money at risk and the R:R all come out confidently wrong. The second came from `data-integrity-reviewer`: `439412` is 4394.12 at XAUUSD's scale and 4.39412 at a five-decimal pair's, so with `symbol` null the integer has no value at all, not merely no label. Both are relationships between columns rather than facts about kinds, which is what keeps them out of D-015's territory: a fifth kind that carries a position inherits both. The DDL is the guarantee; the Zod rule is the sentence he reads first (D-025) | a reversed stop that every derived figure silently believes; a stored price nothing can interpret; a cross-field rule written as a list of kinds |
| D-089 | The reviewer's extra CHECK landed as **migration 0003, not an edit to the uncommitted 0002** | 0002 had never been committed, which normally means fixing it in place. It had, however, already **run**: a live `pnpm dev` with `node --watch` restarted on save and migrated the real journal before anyone dry-ran it. (It survived — 4 cards, 4 image rows, 0 orphans — only because D-084 had landed first.) Editing 0002 would have left the live database holding a version of it that no longer exists in the repo, repairable only by hand surgery on the one database in this project that must not be touched. §8's rule is about schemas as much as prose: **append, do not rewrite.** The second rebuild is cheap now precisely because D-084 made it so — it has since run clean over 4 image rows in the live journal and 108 in the e2e one. **The operational lesson is the sharper half: on this machine, saving a `.sql` file *is* running it** | a migration edited after it has run somewhere real; a journal repaired by hand |
| D-090 | The e2e `openADay` helpers wait for the picker to be **enabled**, not visible | `NewCardBar` is `disabled={dayView.loading}`, so it renders before the day arrives, `toBeVisible()` passes against the disabled bar, and then `N` — which moves focus to its first button — does nothing, because a disabled button cannot take focus. The assertion that followed failed, pointing at the keyboard map, which had been working the whole time. ~1 run in 3. Same shape as §7's four: the harness believed something about its own setup and nothing checked it. Fixed in all three copies; the product is deliberately unchanged, because whether `N` should do something better during a load is a real question and a separate one | a suite that fails a third of the time and stops being read; "fixing" a flake by changing the product |
| D-091 | `plan_source` and `from_plan_card_id` are columns that **no card kind declares**, so D-015's rule forces them NULL on every row | the schema makes room; nothing renders it. Both carry kind-conditional CHECKs, which SQLite cannot add by `ALTER`, so leaving them to 11c would have cost a second full rebuild — and that rebuild is this same cascade, run again against a journal with more in it. 11c gives each to a kind's payload schema in one line and nothing else changes. **One thing 11c must build rather than inherit:** a CHECK cannot look at the referenced row, so nothing in the DDL stops a trade linking to a NOTE, or to a plan in another account. `data-integrity-reviewer` flagged it; it is inert while no kind can write the column, and it becomes an application-layer check the day one can | a second rebuild for a constraint that was foreseeable; assuming a foreign key implies the *kind* of the row it points at |
| D-092 | `PLAN` is inserted at **index 1** of `CARD_KIND_IDS`, not appended | the picker is read left to right and the digits are learned from it, so the order should be Part 2 §9's lifecycle — the chart read, the commitment, the entry, the outcome, with the catch-all last. Appending would have cost nothing and taught a picker that runs analysis → trade → result → note → plan, with the one card that comes *before* a trade sitting after the result of one. The renumbering is real (`#trade` 2→3, `#result` 3→4, `#note` 4→5) and it is as cheap as it will ever be: four cards had been written when this changed | a keyboard map whose digits are stable but whose order teaches the wrong sequence; renumbering later, when there is muscle memory to break |
| D-093 | The position columns live in **one shared declaration**, `shared/card-kinds/position.ts`, spread by both `#plan` and `#trade` | Part 2 §10 requires the two kinds to carry identical fields — that symmetry is the only thing that makes *"did I do what I said I would?"* answerable — and 11b held it with a comment in `trade.ts` asking politely. One declaration makes drift impossible instead of discouraged, and `plan.test.ts` asserts the two field lists are equal in both directions, so a column added to one and forgotten on the other is a red test rather than a silent asymmetry discovered a month later | a comment as the guarantee; two lists that agree today; a "position" mixin that non-position kinds could reach for |
| D-094 | **`targetTouched` resolves §11's contradiction in the human's favour**, and lives in form state rather than in a column | §11's `stop` row recomputes the target to 2R and its `target` row calls a target edit "the human choosing a different reward"; both cannot hold after he has moved it. D-082 implemented the `stop` row literally and flagged it. The ruling: **2R is a seed, not an invariant** — the target tracks it until he types in the target, after which moving the stop changes the displayed **R:R**, not the target. A card exists to record what he intended, and silently rewriting a hand-chosen 3R target because he nudged a stop destroys the one thing the card is for. Not a column, because it describes an editing session and not a plan; it dies with the form. It opens **`true` on a card that already has a target**, which is the half that matters a week later — reopening a saved 3R plan and nudging the stop must not snap it back | a form that overwrites a number the person chose; a column recording how a card was typed rather than what it says; 2R enforced as a rule when it is his own minimum to aim at |
| D-095 | The risk form is **small components each parent lists**, not one component with a `mode` | Part 4 §18 and Part 5 §21 are explicit: the two cards run the calculation in opposite directions (a plan turns a percentage into a size, a trade turns a size into the risk it ran), and that difference must be *which fields the parent renders*. So `PlanForm` lists a risk-percent box, `TradeForm` lists a volume box, and everything genuinely common — the instrument, the direction, the three prices — is `PositionFields`. §21 names the failure mode by name, so the check is mechanical: `grep` the folder for `mode`, `isPlan`, `readOnlyFields`. It is clean, and 11c′'s scratch calculator is a third parent that lists whichever boxes it likes rather than a fourth branch | a `mode: 'plan' \| 'trade'` prop; a `readOnlyFields` set; building the same form twice |
| D-096 | The draft owns every box **except the one with the caret in it** | the boxes have to move on screen — the whole of §11 is stop, target and volume recomputing when the entry changes — so their text is re-derived from the draft after every edit. Doing that to the box being typed in is the classic controlled-input defect: `4394.1` parses to `439410` and re-renders as `4394.10`, putting a `0` under his caret that he did not type. One line in `useRiskDraft` (`{...textsFor(next), [field]: text}`) buys both. The same reasoning produced the trailing-separator tolerance: `4394.` is not a mistake, it is someone mid-keystroke, and without it the derived figures blank for exactly one keystroke every time a decimal point is typed | a form that reformats under the caret; derived figures that flicker while a number is being typed |
| D-097 | **A box with text in it that is not a number refuses the save**, named beside the box (`positionErrors`) | found in a browser, not by a test, on the day it was written: typing `4408.253` into a target on gold — quoted to two decimals — left the digits in the box, **saved the card, and stored no target at all**. Silent, and every test passed, because a null target is a perfectly valid target. Returning null while he types is right; the identical null at submit means the value is being dropped. This is UX rule 4 in its quietest form and CLAUDE.md priority 2 in its most deniable. `ResultForm` already ran exactly this guard over its two money boxes, which is what made it obvious once it was seen. **The sixth session running that a browser found what the suite could not** — see §7's banner | a save that discards what was typed; a parser whose leniency during typing leaks into persistence |
| D-098 | The `#trade` and `#plan` body field is labelled **"Notes"**, not `BodyField`'s default "Entry" | these forms now have a price field called Entry, and two controls with the same accessible name on one form is an ambiguity a screen reader cannot resolve and a genuine misread for everyone else — on the two cards where "entry" already means something specific and numeric. Caught by the e2e suite going ambiguous, which is the rare case of a test noticing a UX problem rather than the reverse | a form with two "Entry" boxes; a label chosen for the shared component's convenience rather than for the card it appears on |
| D-099 | `shared/price.ts` grows `parseDecimalToScaled(input, scale, subject)`, and `parsePriceToScaled` delegates to it | a price is not the only decimal typed into this app: a volume is `0.04` lots at a scale of 100 and a risk percentage is `1.00%` into basis points — the same digit-reading operation, three times. D-022's rule is that a second money parser is the defect; three scaled-decimal parsers would be that defect twice over. The only thing that genuinely differs is the noun in the error message, so the noun is an argument. `parsePriceToScaled` keeps its own wrapper because its message has to name the instrument's precision — *"gold is quoted to 2 decimals"* is what he needs when `4394.125` is refused, and it is the message D-097's guard shows him | three near-identical parsers that disagree at the edges; one parser whose error says "price" on a volume field |
| D-100 | `font-variant-numeric: tabular-nums` goes on the design system's `.control`, not on the risk form's inputs | the risk form recomputes on every keystroke, and with proportional digits `0.19%` becoming `0.21%` shifts every character beside it — the form appears to twitch while it is being filled in. The money boxes have always had the same problem quietly. Putting it on the primitive fixes both and means the next numeric field inherits it; putting it on one feature's inputs would have been the same fix applied narrowly enough to need applying again | a `numeric` boolean on `TextInput`; a jittering read-out; per-feature typography that drifts from the system |
| D-101 | Whether a card **has a position** is tracked as it happens, never inferred from which boxes ended up full | `data-integrity-reviewer`'s SEVERE, and D-097's defect one layer up — the more insidious layer, because here the values were perfectly valid. `positionPayload` first asked *"are any of entry, stop, target or volume filled in?"*, which never mentions `direction` or `risk_pct_bp` — both of which a person can set with no price typed. Flip the dropdown to SHORT, or type `2.00` into Risk %, save with no prices, and both were nulled on the way out: no error, because a dropdown is never "unparseable" and `positionErrors` had nothing to object to. The general shape: **a value left at its default and a value deliberately set to the default are identical in the data and differ only in what happened**, so what happened is what gets recorded — the same argument as `targetTouched`, and form state for the same reason. An edit of a saved card counts too (`cardHasPosition`), or fixing a typo in a note would strip the position the card arrived with. There was no test for this file at all; there is one now | a phantom `XAUUSD Long` on every words-only plan; a chosen direction discarded by a question that never asked about it; a payload gate reconstructed from values rather than from events |
| D-102 | `RiskContext.balanceMinor` is `number \| null`, and **`null` is not zero** | the same reviewer's MODERATE. `MonthPage` passed `view.data?.balance_minor ?? 0` while the month request was in flight, and a **prop account can genuinely sit at zero** — so the fallback was indistinguishable from a real balance. Sizing against it produced no volume and reported *"even the smallest lot risks more than that"*, which is a confident claim about the stop being too wide in answer to a request that had not landed. Nothing persisted was wrong (`balance_at_plan_minor` is computed server-side, D-087) but a plan could be saved with no size when it should have had one. Exactly two figures depend on the balance — the **percentage**, and a volume sized **from** a percentage — so those go quiet and say why, while the money at risk, the R:R and a trade's typed volume keep working, because they only ever needed the instrument | `?? 0` on a quantity whose zero is meaningful; a missing input reported as a refusal; hiding the whole form because one derived figure is unavailable |
| D-103 | `CardKindDefinition.linkedFrom` — the kind a card may be recorded from (PLAN on TRADE, null elsewhere) — is what the link rule, the open-plans query and the future button read | the linkage has to know "a trade comes from a plan" in three places, and each would otherwise spell a kind outside the registry, which D-062's guard fails. 11c's `scope-warden` moved this field out of that session and into this one, with the linkage it serves. Two invariants that the type cannot express are registry tests in D-063's style: the field is set exactly when the schema declares `from_plan_card_id`, and **a kind that is linked from never itself links** — the property the restore ordering (D-106) depends on | `kind === 'PLAN'` in the repository; a status column; a link chain nobody decided to allow |
| D-104 | `from_plan_card_id` is **write-once**: omitted from `UpdateCardInputSchema` *and* outside the repository's UPDATE | D-087's exact reasoning, for the second column it applies to. A patch that could re-point a trade would rewrite *which* intention this execution answers — the one fact the link exists to keep — and would skip the create-time D-091 check entirely. Excluding it at the data layer makes the guarantee a property of the repository rather than of who calls it. `ON DELETE SET NULL` still clears it, because that is the DDL acting. The cost, accepted: a trade recorded from the wrong plan is corrected by deleting and re-recording it | relinking a trade after the fact; a guarantee that holds only while the HTTP schema is the only caller |
| D-105 | D-091's rule is a **pure function in `shared/card-kinds/link.ts`**, enforced inside `createCard` and refused with a typed `CardLinkRefused` that the http layer maps to 400 | a CHECK cannot look at the row a foreign key points to, so the kind and account of the target have to be checked in code — and two callers need the same answer: the repository before an INSERT, and `BackupSchema` before a restore copies a file. Two copies of the rule would be D-022's two-parsers defect with a foreign key in it. The repository, not the route, because `restoreNewestBackup` calls `createCard` directly (D-087's argument again). The error is a type of its own so the route can map it by `instanceof` without the repository importing upward, the arrangement `BackupRefused` already uses | `kind = 'PLAN'` in SQL; a route-only check a restore walks around; a raw `SQLITE_CONSTRAINT` string as the explanation |
| D-106 | Restore inserts **every unlinked card, then every linked one**, and `BackupSchema` validates each link with the same rule before anything is touched | found while *planning* 11c′, not by a test. `journal.json` lists cards in `listAllCards` order — account, day, position, id — and the self-referencing foreign key is checked on every INSERT, so a trade back-filled onto an earlier tab than its plan is inserted first and meets a plan that is not there yet: **a valid backup that cannot be put back**. It was inert until the link became writable, and would have gone live the day the button shipped. Two passes are sufficient because of D-103's one-level invariant, which is a test; a chain would need a topological sort, and that test would say so first. `restore-links.integration.test.ts` asserts the trade really is listed first before restoring — the precondition, asserted (§7) — and was run red against the unordered insert | a restore that refuses a backup this app wrote; a validator that lets through a file the INSERT will refuse after the files are copied |
| D-107 | The open plans are **a left join, derived at query time** — `listOpenPlans`, kinds from `linkedFrom` — and migration 0004 adds `idx_cards_from_plan`, with an `EXPLAIN QUERY PLAN` test that the join uses it | Part 2 §9: a `PLACED / FILLED / CANCELLED` column is a second source of truth kept in step with the link by hand, and the day it drifts the list is wrong with nothing to show for it. Derived, deleting the trade reopens the plan with nothing to repair. 0002 and 0003 had not indexed the column — confirmed on 11c — and the index was deferred to land with its query. Index-only, so no rebuild and no cascade hazard; written with the dev ports confirmed empty (D-089). The query-plan test exists because an index the planner ignores is a migration that buys nothing, and nothing else would notice | a status enum; an index a session ahead of its caller; an index nobody proves is used |
| D-108 | `shared/no-absence-as-zero.test.ts` bans `?? 0`, `|| 0`, `?? ''` (and `??=`/`||=`) on any domain number — the four integer suffixes, or a balance — with **sanctions matched by exact expression** and a test that fails on a stale one; `netMinor` replaces `profit_minor ?? 0` on the balance path and **throws** | D-097, D-101 and D-102 were one defect (see the banner above §6's table), and D-102 was exactly this shape. Scoped by suffix because `counts.get(day) ?? 0` is correct and a guard that argues with correct code gets switched off (D-080). It found four real hits. The two on the balance path were a null that `CardSchema`, the DDL and D-063 all make impossible, silently worth zero in the one number the app exists to get right — so they throw now: a loud failure on a state that cannot exist beats a quiet wrong balance on one that somehow did. The two in `useRiskDraft` are sanctioned by name, with the reason each zero never persists — and the first of those reasons was *not true* until D-109. The walk shared by all three AST guards moved to `shared/source-files.ts`, as the float guard's own note said to at three | a guard over every `?? 0`; a file-level waiver; an allow-list that outlives what it allowed; a balance that absorbs an impossible row |
| D-109 | An **empty Risk % box on a plan with a position refuses the save** (`blankRiskError`, run by `PlanForm` only) | the guard's second hit, followed to where it lands. `useRiskDraft` reads an empty box as zero so the recomputation can keep working while a number is retyped — correct while typing, and nothing false is on screen because the box with the caret keeps its own text. At save the same zero was stored as *"planned to risk 0%"*, a number he never typed, and the reopened card showed `0.00` where he had left a blank: D-101's class exactly, found by reading the guard's output rather than by a person. Zero typed as `0.00` is still accepted — that is a decision. Only `PlanForm` asks, because only it renders the box; a refusal on a trade would name a field that is not on screen | a silent 0% plan; a refusal message beside a control that does not exist |
| D-110 | `e2e/round-trip.spec.ts`: for every kind, type every field through the DOM, save, **clear `localStorage`**, reload, reopen, and compare **screen to screen** — every labelled control, read through `label[for]` | unit and integration tests call the API directly, so they never see what a form drops on the way; the e2e specs asserted what they were told to. The comparison is against what was *on screen at save*, not what the recipe typed, so every box the form recomputed on its own (§11) is inside it — which is where D-097 and D-101 both lived. `localStorage` is cleared and the draft notice asserted absent, because a draft restores the same values and would let the test pass with the server holding nothing (§7). Completeness is asserted against `CARD_KIND_IDS`, so a sixth kind without a case fails. **Proven, not assumed:** with D-101's inference put back into `usePositionForm`, the partial-plan case went red (`Symbol` came back empty) and was reverted. Honest limit: it would have caught D-097 only if a case typed an over-precise price, which is now a refusal and belongs in a different kind of test | a round-trip that compares against its own recipe; a reload a draft can answer; a new kind arriving uncovered |
| D-111 | `e2e/helpers.ts` holds `openADay`, `blur` and `dialogClosed` — **moved, not reshaped**, with the flake notes that explain each | the round-trip spec would have been the fourth copy of `openADay`. The notes travelled with the code because every one records a flake that already happened (D-060, D-090); a helper stripped of its reason is one someone "simplifies" back into the flake | a page-object layer; four drifting copies |
| D-112 | `kind` is **write-once**: omitted from `UpdateCardInputSchema` and added to the repository's `NEVER_UPDATED` | `data-integrity-reviewer`'s MODERATE on the 11c′ diff. D-091 is checked when a link is *created*, and D-104 froze the linking side — but the linked-to row's kind was still patchable, "because the DDL allows it; nothing in the app offers it", which is the caller-property argument D-087 and D-104 both reject. Reproduced: `PATCH` a recorded plan to `{"kind":"TRADE"}` answered 200, the trade was left recorded from a trade, the plan left the open list, and `takeBackup` then threw on every run because `BackupSchema` (D-106) correctly refused the journal. Loud rather than silent, and API-only today — but a journal that cannot be backed up is one step from one that cannot be restored. A card is the kind it was written as; nothing in the spec ever asks otherwise. **Writing the test for this found a second defect underneath:** `updateCard` excluded never-updated columns from the SET but not from the *merge*, so a patch naming `kind` was validated as if the kind had changed — refused for a plan with a position, and for a words-only plan accepted and **returned as a NOTE while the row stayed a PLAN**. The patch is now stripped of every never-updated column before the merge, so the row validated, the row written and the row returned are one row; that also closes the same lie for `from_plan_card_id` and `balance_at_plan_minor` | a kind change guarded by a "is anything linked to this?" query that every future link would have to remember; a backup that fails for a reason the UI cannot reach or explain |
| D-113 | A `#trade` saved **with no volume stores no risk**: `riskOfTheSizeSent` nulls `risk_pct_bp` and `risk_input_mode`, run by `TradeForm` only | the reviewer's second MODERATE, pre-existing and found by probing the absence guard's documented blind spot — a *non-zero* default. The draft opens at the plan default of 1.00%, so a trade typed with an entry and a stop and no size stored `risk_pct_bp = 100`, `PERCENT`: a risk nobody chose and no trade ran, on a form that shows neither value — and exactly the column the plan-versus-trade comparison will read. A trade's percentage is what the size it sent came to (D-083); with no size there is nothing it came to. `PlanForm` keeps the default because on a plan the 1.00% is in the Risk % box, on screen, where he chose to leave it. The reviewer's MINOR is folded in: the guard's second sanction claimed an emptied money box's zero was never stored, and it is — through a visible `0.00` in the % box, by design — so the sanction now says so and a test pins it | a seeded default read later as a decision; a sanction whose justification is not true |
| D-114 | **The Symbol box shows the symbol the save writes.** `resolveSymbol` derives both from whether the card has a position; choosing "—" is recorded as *no position* (`PositionIntent` `CLEARED`); a restored draft carries a position exactly when its Symbol was not empty | D-101's twin, from the owner's own report: a new plan displayed `XAUUSD`, and with no position control touched it saved no symbol and reopened as `—`. D-101 was a chosen value discarded; this was an unchosen value displayed — one root, the form's display and the record never made to agree. Not cosmetic: a stored price is an integer whose meaning *is* its symbol (D-088). The rule is *a position ⇒ a symbol, defaulting to the single instrument; no position ⇒ no symbol*. Deriving the default at render also closed a latent race: instruments load asynchronously, and a dialog opened before them kept a null symbol for life. **Proven red first** — the words-only round-trip case was added before the fix and failed on exactly this (`Symbol` `XAUUSD` at save, empty after reload) | a default in the box the payload does not send; a position with no symbol; a restored draft's position inferred by comparing it with the opening values |
| D-115 | **"Record the trade" is a third dialog target, `{ mode: 'record', kind, from }`, plus a `seed` of data on the Form.** The link is added by `CardFormDialog` on create; the numbers by `seedFrom` | Part 2 §9: the button creates, never converts. The Form never sees the link (write-once, D-104 — the image-retry path is an update and correctly sends none), and the seed is data rather than a mode: a seeded form is an ordinary new card whose boxes are filled in. `seedFrom` carries every column both kinds declare **except** `body`, the link, `balance_at_plan_minor`, `risk_pct_bp` and `risk_input_mode` — on a trade the percentage is what its size came to against its own balance (D-083, D-113), so copying the plan's would store the intention in the column that records the execution, which is the column the later comparison reads. `openingDraft` replays the seeded volume as §11's volume edit to work it out. A column the plan left empty arrives empty (scope-warden's edge case, a hand-written test). **Proven red** — with the link dropped from the create call, `e2e/plan-to-trade.spec.ts` failed where the plan should have left the open list | converting or mutating the plan; the plan's risk % stored on the trade; a Form that knows about links; a `mode` inside the fields |
| D-116 | The Record button appears **only on cards in the open-plans set**, and only once the balance has loaded — on the card and in the strip alike | membership is the whole test, so `CardList` still reads no kind: the set is the server's `linkedFrom` join (D-107). A recorded plan is not open by §9's own definition, so it offers no second trade; partial fills and re-entries are asked for nowhere (scope-warden ruling B). The balance gate exists because the recorded trade's percentage is computed as its form opens, and there is no honest percentage of a balance still in flight (D-102) | an accidental second trade linked to one plan; a `kind === 'PLAN'` in the list; sizing against an unknown balance |
| D-117 | **The open plans are a strip on the month page, between the header and the day tabs, account-wide** | he asked for it so the app can sit beside TradingView and MetaTrader and answer *"what do I have working?"* at a glance — so it has to be visible with any day selected or none, and a plan written before the open is still working when the tab moves on. One dense row per plan: its day and time (a link to that day), the same `PositionSummary` line its card prints, its words, the button; one line when empty. A sidebar would narrow the card list in a window already sharing the screen with two others; a route is navigation. Re-read after every write, with the day and the month (D-036) | a status column; a sidebar; a separate page; a list bound to the month or the day |
| D-118 | **`PositionFields` takes `PositionFieldsSource` — the eight things it reads — rather than a card's `PositionForm`**, and the scratch calculator is its second parent, over `useRiskDraft`, with a typed account size and a `rebase` operation | Part 4 §18: *if the component cannot serve both parents without a flag, the seam is wrong — fix the seam.* It could not: its prop type demanded a draft fingerprint, a baseline and a restore it never read. Narrowing the type moved the seam; the calculator supplies the same eight values a card does, and `grep` for `mode`/`isPlan`/`readOnlyFields` is still clean. `rebase` exists because a *typed* balance changes while the form is open and a card's never does: it replays whichever risk he typed last against the new balance — §11's own row — instead of an effect re-syncing state. A typed account of zero is refused where a derived zero is kept (D-102): typed, it is a slip, and a percentage of it is not a size. `C` opens it with or without a day selected; so does a toolbar button. It saves nothing and keeps no draft. §19's stop-as-distance and an OS hotkey were cut (the spec, D-006) | a `mode` prop; a second risk form; an effect that resizes on a balance change; a draft of a question |
| D-119 | Three files split on 11c″ **by exact line range, with a script that asserted its markers before moving anything** — `PositionForm.tsx` → itself + `PositionFields.tsx` + `positionRules.ts`; `useRiskDraft.ts` → itself + `draftFrom.ts`; `MonthPage.tsx` → itself + `useMonthData.ts` + `MonthHeader.tsx` + `AccountUnavailable.tsx` | CLAUDE.md rule 11, on files this session was growing: `PositionForm.tsx` had reached 488 lines and `MonthPage.tsx` 283. The comments in them record defects already paid for (D-097, D-101, D-113), and §8 exists because prose lost in a rewrite is lost silently — so the move was mechanical rather than retyped. The absence-as-zero guard's sanctions match by path and expression, and still match, because the sanctioned lines did not move | a split that retypes the reasoning; a 500-line form file kept for convenience |
| D-120 | **Known, and deferred: Direction "Long" and Risk % "1.00" on an untouched new plan are displayed and saved NULL** — D-114's shape, not fixed | recorded rather than fixed by `scope-warden` (ruling A). Unlike Symbol, a reopened words-only card shows the same defaults again, so no screen disagrees with itself and the round-trip spec cannot see it; and the fix needs design this brief did not contain — a blank Direction option, a blank risk default, a change to §11's seed. Written beside D-114 so the session that builds the plan-versus-trade reading sees it first: those NULLs are correct, and it is the display that is not | claiming the Symbol fix closed the class; new form design arriving because the file happened to be open |
| D-121 | **A trade keeps a risk percentage only when a volume, an entry and a stop were all sent** — `riskOfTheSizeSent` asks the same three questions the risk calculation needs | `data-integrity-reviewer`'s SEVERE on the 11c″ diff, pre-existing in shape and reopened by the button. D-113 asked only *"was a volume sent?"*, but a volume with no stop has no risk to measure: §11's volume row then leaves the percentage at the 1.00% seed, the read-out correctly shows none, and the save stored 100 bp anyway. Reachable by clearing a seeded stop on any trade, and by recording the trade from a plan saved without a stop — whose seed carries the volume and deliberately not the percentage (D-115), so nothing was left to overwrite the seed. The absence-as-zero guard names exactly this blind spot in its own file (*a non-zero default, sometimes right, sometimes the same defect*); this was the second kind. Unit tests for both a missing stop and a missing entry, **run red first** at `risk_pct_bp: 100` | a stored percentage the screen says cannot be computed; a guard keyed on the presence of one input to a three-input calculation |
| D-122 | **`DRAFT_VERSION` 1 → 2**, because what a stored draft's `symbol` *means* changed, not its shape | the reviewer's MODERATE. Under D-114 a draft's symbol is the record of whether the card had a position; a version-1 draft of a words-only plan holds `XAUUSD` too, because the old form displayed it on every new plan — so restoring one would give that plan a position he never chose, and because the Risk % box also restores as `1.00`, nothing would refuse it. There is no way to read a version-1 symbol safely under the new rule, so it is not read — twice over: the version is in the storage key, so a version-1 draft is never looked up, and it is in the payload, so one that somehow was would fail to parse. **The cost, stated:** an unsaved draft from before this build is dropped silently, so the hand-off asks him to save any open card before reloading onto it. The bump also exposed `draft.test.ts`'s fixtures: the valid draft, three "refused for another reason" strings and the storage-key test hard-coded `1` as the current version, and one hard-coded `"v":2` as *the future* — which the bump made the present. All six now compute from the constant; the key test was caught only by the full run at version 2, not by the red proof, which ran at 1. The new version-1 test was **run red** with the constant set back to 1 | a version bump reserved for shape changes; a restore that guesses what an old field meant; a fixture whose "future" quietly becomes the present |
| D-123 | **`e2e/display-vs-record.spec.ts`: the screen at the moment of saving is compared with the row the server holds**, through a hand-written per-kind table (`e2e/screen-vs-row.ts`) that is exhaustive both ways — a label or read-out figure no entry names fails, and a column not structural, not named and not listed as deliberately unshown fails. The recipes moved to `e2e/form-cases.ts`, shared with the round-trip spec | `ADDENDUM_display_vs_record.md` §2. The round-trip spec compares the screen with itself across a reload, so it asserts *what I typed comes back* and cannot see a default displayed, saved as nothing and displayed again (D-120). Compared in record space through the shared parsers. The table is written by hand because one generated from the forms would agree with them by construction (§7). **Proven red** with D-114 put back, and its first run against the 11c″ build found five disagreements: D-120 on a plan *and on a trade*, the Risk amount box showing the realised risk twice, and money that is not a whole basis point — which the brief did not contain | a round-trip taken as proof the row is right; a table derived from the code it checks; an unshown column nobody decided about |
| D-124 | **An open plan is a plan with a position**: `POSITION_FACT_COLUMNS` in `shared/card-kinds/position.ts` is the one answer to "does this card have a position?", read by the form (`cardHasPosition`) and by `listOpenPlans`, whose SQL predicate is generated from the same constant | the owner's browser pass: a words-only plan sat in the strip whose job is *"what do I have working?"*, offering a button that could only record an empty trade. Still derived at query time, still no status column (D-107). `balance_at_plan_minor` is left out because the create route writes it on every plan, words-only included (D-087), and `risk_input_mode` because it never travels without `risk_pct_bp`. Written once so the strip and the form cannot drift, which is D-003's argument at the size of a set. The query-plan test now explains the statement `listOpenPlans` really runs (`OPEN_PLANS_SQL`), not a copy the predicate had left behind | a words-only plan in the strip; two lists of position columns; an index test over a query nobody runs |
| D-125 | **D-120 closed: Direction and the risk boxes show nothing until the card has a position, then exactly what saves** — `shownPosition` in `positionRules.ts`; `DirectionField` takes `null` and shows a disabled `—` | the addendum's §3 decision, D-114's rule for the two fields that carry defaults of their own. D-120 deferred it as needing design; it needed none. The draft keeps its seeds, so the first keystroke still sizes at 1.00%; only what is *shown* of it changed. The `—` is not choosable: taking a position back off a card is Symbol's `—`, which also empties the prices, and two ways would be one too many. The calculator keeps showing the defaults — D-120 is a record disagreeing with its screen, and the calculator records nothing | a toggle asserting a direction nobody chose; a second way to clear a position; blank defaults in a question that saves nothing |
| D-126 | **The Risk amount box holds the request; the read-out is the only place the realised risk is reported.** `textsFor` (moved to `risk/texts.ts`) shows `riskBudgetMinor(risk_pct_bp, balance)`, and the box is derived at render except while he is typing in it | the owner's 19,900 screenshot: `RISK % 1.00` beside `RISK AMOUNT 190.00`, two typeable boxes with identical styling contradicting each other, because 190 is 0.95%. §11's "the figure displayed is the realised risk" is true of the read-out and was wrong for a box. Derived at render because a stored copy was stale on two paths (a restored draft, instruments arriving after the form opened) — `data-integrity-reviewer` | an editable field that rewrites itself to a number he did not ask for; a stored copy of a derived text |
| D-127 | **Money that is not a whole basis point snaps, when he leaves the box, to the amount the card can record** (`settleMoneyRequest`) — the owner's ruling on D-123's fifth finding | the row stores basis points, so `150.37` of 10,000 comes back as `150.00`; on a 19,900 account one basis point is $1.99, so nearly every round amount lands between two. Snapping on leaving the box is visible at the moment it happens and costs no refusal. It runs **only if he typed in the box since it last settled** — a flag set as it happens; the first cut compared texts, and tabbing through a stale box then re-sized a volume he had typed (`data-integrity-reviewer`, MODERATE). Refusing at save was rejected as hostile at 19,900; storing the money itself needs a column, and a migration, and is deferred | a box showing money the row cannot hold; a refusal on most dollar amounts; a settle inferred from text |
| D-128 | **`Ctrl+Enter` leaves the focused field before it submits**: `flushSync(() => active.blur())`, then `requestSubmit()`, then focus goes back | `data-integrity-reviewer`'s SEVERE on the 11d diff. A click on Save moves focus, so every `onBlur` has committed before the save reads the form; the chord never did. `159.99` saved by the chord stored 1.60% beside the 0.15 lot sized from the typed amount, where a click stored 0.16 — and the guard could not see it because every recipe step ends with `Tab`. `flushSync` is what makes the blur's state visible to the submit, since React reads the form's current handlers at dispatch. Focus is restored so a refused save leaves the caret where it was | two save paths that save different things; a settle-on-blur that the main keyboard path skips |
| D-129 | The calculator's **Account size moved into "Risk and size"**, beside Risk % as a pair; `MoneyField`'s hint reads **"Up to two decimals, e.g. 125.50"** | the account size is not a property of the position but the denominator that gives `1.00%` its meaning. Two pairs rather than four across: the dialog is 32rem, and four labels with hints in a quarter each wrap into noise. The hint said "Two decimals" under a box that took `20000`; now it says what `parseMoneyToMinor` accepts. `design:ux-copy` is not an installed skill, so the copy was checked against the parser rather than a guide | a hint describing a rule the field does not enforce; a denominator filed as a property of the position |
| D-130 | **The screenshot viewer (`Lightbox`) is `Dialog` with an explicit `size="viewer"` variant**, loading `/media/${file_path}`, with `←`/`→` through a new `onKeyDown` prop and `aria-disabled` at the ends | `PHASE2_CARD_INTERACTION_SPEC.md` §4. The native `<dialog>` brings the focus trap, `Esc` and the backdrop (D-033), and focus goes back to the thumbnail through D-068's unmount restore. The source is the original, never the thumbnail — asserted against the stored row, and proven red with `thumb_path` put in. `aria-disabled` rather than `disabled`, because a disabled button drops focus and leaves the arrows with nowhere to land (day-10 M5). Out, per §5: zoom, pan, a download, crossing cards | a thumbnail scaled up; a hand-rolled modal or a lightbox library; a `wide` boolean on `Dialog` |
| D-131 | **Clicking a card opens it, and the keyboard's way in is the existing Edit button** — the `<li>` in `CardList` calls the same `onEdit`, with no role and no tabindex; `clickOpensCard` ignores anything matching one selector (`button, a, … dialog, [data-own-click]`) and any click that ends a text selection | §3: a card holding buttons and images must not be a `<button>`. **The owner ruled for the Edit button** over the spec's title/timestamp example: it is already the one opener in the tab order, and a second would add a tab stop and churn every spec that clicks Edit. `dialog` is in the selector because the viewer renders inside the card and React bubbles its clicks there. Proven red for all three: the image click, the selection, the tab order. **Cannot see:** a double-click to select a word opens the card on its first click; the only fix delays every click | a card-sized `<button>`; three special cases where one selector covers the next; a card that opens when he was reading |
| D-132 | **The keyboard map ignores every key while any `dialog[open]` exists**, whoever opened it | `enabled` covered the dialogs `MonthPage` owns; the viewer is opened by the card holding the image, and the page never hears of it — so `1` over a screenshot started a new card behind a modal. Asking the DOM covers that dialog and any later one without threading each up to the page. Proven red by removing it | a keyboard map that knows a list of dialogs; a card form opened under a modal |
| D-133 | **A row with no balance drops the rail and gives its width to the text**; rows handed a balance keep the 8rem column — an amendment to D-032, the owner's ruling | the brief called it "an empty image column"; in the repo it is the balance rail, empty on every card but a #result, with a visible rule. Beside TradingView the window is narrow and the empty column cost most of a note's line. Decided by the `balance` slot, never the kind, so #result rows still line up with one another down the day | an empty ruled column on four kinds of card; a kind check in `CardShell` |
| D-134 | **`risk_input_mode` travels with `risk_pct_bp`, asserted by the display-vs-record guard on every row it saves — not yet by the DDL** | `data-integrity-reviewer`'s MODERATE on the 11d diff. D-124 leaves the mode out of `POSITION_FACT_COLUMNS` on the promise that it never appears without a risk, and nothing enforced the promise: a words-only row holding `PERCENT` would have passed the schema and the spec. No path writes one today (`positionPayload` and `riskOfTheSizeSent` null both together). The assertion was **proven red** with `PERCENT` put into the no-position payload. **Not closed, and one path can break it today**: the reviewer's second pass showed a partial `PATCH` of `{"risk_pct_bp": null}` onto a PERCENT plan stores a mode with no risk — API-only, no screen reaches it. The cheap guard is a `CardSchema` refinement and needs no migration; it was deliberately **not** added in passing, because `CardSchema` parses every read, and a row already breaking the rule would turn its day into a 500. The session that adds it first counts existing violations in the real journal, then adds the refinement, then the `CHECK ((risk_input_mode IS NULL) = (risk_pct_bp IS NULL))` in a migration |
| D-135 | **A card form saves once at a time**: `CardFormFrame` guards `handleSubmit` with a synchronous in-flight ref, and the save chord ignores key repeats | `data-integrity-reviewer`'s second pass, a MODERATE that predates 11d and was found by reading code. `saving` disables the Save button, but `requestSubmit()` from `Ctrl+Enter` does not care, and a create that has not answered leaves nothing saying a card exists — so a second chord, or a held key, wrote a second card and uploaded the staged screenshots twice. A ref rather than the `saving` state, because state is seen only after a render and the second submit can arrive before one. **Proven red** first: a held create and two chords left two cards on the server | a disabled button taken as a guarantee against a second submit; a duplicate card and duplicate files from one keystroke held too long | a promise in a comment standing in for an invariant; a migration written to close a finding with no dry run |
| D-136 | **The card's prose body is not part of the click-to-open surface**. Each kind's body `<p>` carries `data-prose`, which is one more entry in `clickOpensCard`'s one selector, and the shared `.body` style sets `cursor: auto`. This amends D-131 | `DECISIONS_after_11d.md` §1, the owner's ruling on D-131's recorded limit: a double-click to select a word opened the card on its first click. He reads Farsi analysis in these cards daily, and double-clicking is how anyone selects a word. The header, metadata row, padding and empty space still open the card. The selection check stays, because a drag from the prose onto the header clicks the card rather than the prose, and the e2e drag case now ends there so the check still has a case that only it catches | a double-click timer, which would delay every open to save one edge case; a fourth special case beside the selector |

---

## 7. Testing strategy

> ### ⚠ Before you trust a green run
>
> **A harness's assumption about what it is talking to must itself be asserted.**
>
> This project has lost four bugs to that one root, and the suite caught none of them:
>
> - **D-039** — client source swallowed by the dev proxy. Blank page, 403 tests green.
> - **D-053** — the paste listener on a sibling element. `Ctrl+V` dead, 542 tests green.
> - **D-060** — an e2e assertion matching the staged strip, not the day list. Green while the
>   upload was still in flight, and the reload then aborted it.
> - **D-070** — the e2e run writing to the **real journal**, answered by a stale server holding
>   the API port. Every spec green, 71 junk accounts in his actual data.
>
> Every one was found by a person looking at a browser or at the data. The shared shape is that
> the harness believed something about its own setup — which module was served, which element
> received the event, which list was being read, which server answered — and nothing ever checked
> that belief. **A passing assertion says the thing it examined was right. It says nothing about
> whether it examined the right thing.**
>
> So: **make the precondition an assertion.** `GET /api/health` and the setup project in
> `playwright.config.ts` (D-076) are that rule applied to the worst of the four. When you add a
> test seam, ask what would happen if it silently failed to take effect — and if the answer is
> "everything would still pass", the seam needs a test of its own.
>
> **A fifth, found on day 11b by `data-integrity-reviewer` rather than by a person.** `makeTempDb`
> creates an **empty** database and migrates it — so migration 0002's `INSERT INTO cards_new …
> SELECT … FROM cards` ran over an empty table in every single test in this repo. The rebuild that
> the whole session was about had never copied a row anywhere the suite could observe. It had copied
> rows twice in reality and both survived, which is exactly the trap: "it worked when I watched it"
> reads like evidence and is not a regression test.
>
> The same sentence covers all five. **A fixture that is convenient is a fixture that is empty**, and
> an empty fixture cannot exercise the code that moves data. When a test's subject is a *migration*,
> ask what state the database was in before it ran, and make that state part of the test.
>
> **A sixth, on 11c, and it is the plainest of them.** Typing `4408.253` into a target on gold —
> quoted to two decimals — left the digits in the box, saved the card, and stored **no target at
> all**. Nothing said so, on screen or on the card.
>
> Every test passed, and they were right to: the payload was valid, because a null target *is* a
> valid target. Nothing was asserting the thing that had gone wrong, because the thing that had gone
> wrong was the difference between *"he did not give me a target"* and *"he gave me one I could not
> read"* — and the code had collapsed those two into one `null` on purpose, correctly, for the
> keystroke case. It only became data loss at save time. See D-097.
>
> The shape it adds to the other five: **a value that is legitimately absent and a value that was
> lost look identical downstream.** When a parser is deliberately lenient, ask what its leniency
> means at the moment of persistence, because that is a different question with a different answer.
> Six for six, every one found by a person looking at a browser or at the data.
>
> **What 11c′ built against the sixth, and how it was checked.** The suite had never done the one
> thing he does every day — type into the form, save, come back later. `e2e/round-trip.spec.ts` does
> it for every kind (D-110), and it compares the screen at save with the screen after a reload, with
> `localStorage` cleared so a draft cannot answer for the server. It passed first time, which by this
> banner's own logic proves nothing, so D-101's defect was put back into the form on purpose: the
> spec went red on the partial-plan case, and the defect was reverted. The restore-ordering test
> (D-106) was proven the same way. **A new test is not evidence until it has been seen to fail.**

> ### Standing rule, from 11c″ — a guard test is proven by the defect it guards
>
> **Every new guard test is proven by reintroducing the defect it guards against, watching it go red,
> and reverting — and the session report says whether it went red.** A guard that has never failed is
> not known to work: a green run says the thing examined was right, never that the right thing was
> examined (the banner above, six times over). Two minutes, and it is the difference between a test
> and a comment.
>
> **A red run counts only when it has been verified red for the reason it states.** Read the failure,
> not just the colour: the assertion that fired must be the one naming the defect, and the step before
> it must have really happened. 11d's restored-draft probe typed `0.07` into a box that already held
> `0.07`, so nothing changed, the test failed for an unrelated reason, and that red proved nothing. A
> red that fails on a precondition, a timeout or a different assertion is a red for another reason. It
> goes in the report as that, never as "went red".
>
> The other half is the same honesty: **say what the guard cannot see.** 11c′ recorded that the
> round-trip spec would not have caught D-097, because an over-precise price is now refused at save
> rather than dropped. Keep writing that sentence.
>
> **11c″'s report, in that form:**
>
> - **Went red** — the words-only `#plan` round-trip case, added *before* the fix: `Symbol` read
>   `XAUUSD` at save and empty after the reload (D-114).
> - **Went red** — `e2e/plan-to-trade.spec.ts`, with `from_plan_card_id` dropped from the create call:
>   it failed at the plan leaving the open list, then passed again on revert (D-115).
> - **Went red** — the two `riskOfTheSizeSent` cases for a volume with no stop and with no entry, written
>   before the fix: both stored `risk_pct_bp: 100` (D-121).
> - **Went red** — the version-1 draft test, with `DRAFT_VERSION` set back to 1: the legacy draft
>   parsed, and only that case failed (D-122).
> - **Found by review, not by a test** — both of those. `data-integrity-reviewer` returned **FAIL** on
>   the first cut of this diff (one SEVERE, one MODERATE, one note), after `pnpm verify` had passed it
>   in full — the banner above, again.
> - **Not red-proofed, said plainly** — the new unit tests (`resolveSymbol`, `seedFrom`, `draftSlot`,
>   `kindRecordedFrom`, the calculator key) were written by hand against expected values and passed on
>   their first run. `e2e/calculator.spec.ts` asserts that the size *moves* with the account and that
>   nothing is written, not what the size *is* — that is `shared/risk.ts`'s hand-computed table's job.
> - **Cannot see** — D-120 (the round-trip compares screen to screen, and a defaulted Direction reads
>   the same both times); and the image-retry path of a recorded trade, where the link must not be
>   re-sent (it is an update, and D-104's repository test holds the write-once rule).
>
> **11d's report, in the same form:**
>
> - **Went red** — `e2e/display-vs-record.spec.ts` with D-114 put back: the words-only plan failed naming
>   `Symbol` on its own line. Its first run against the 11c″ build then found five disagreements before
>   anything was fixed (D-123).
> - **Went red** — `listOpenPlans`' words-only integration case with the position predicate taken out (D-124).
> - **Went red** — `risk/texts.test.ts` (`190.00` for `199.00`, `''` for `100.00`) and the calculator spec's
>   19,900 case, before A4; the calculator's "Account size in Risk and size" assertion, before A5.
> - **Went red** — `e2e/card-interaction.spec.ts`, in two runs of reintroduced defects: the thumbnail as the
>   viewer's source, a digit over the viewer, the rail always drawn, the own-click check removed, the card
>   surface given a tabindex, and the selection guard removed — twice, because the first time the
>   precondition assertion fired before the defect's own, and the order was fixed and re-proven.
> - **Went red** — the reviewer's three, each written before its fix: `Ctrl+Enter` from Risk amount (15 lots
>   stored for 16), a mode without a risk (D-134), a restored draft tabbed through (`0.04` became `0.03`).
> - **Went red** — the reviewer's second pass: two `Ctrl+Enter` presses during a held create left two cards
>   (D-135), written before the fix. That pass returned **PASS**, with the double save and D-134's open
>   `PATCH` path as its two MODERATEs; the first is fixed, the second is recorded, not closed.
> - **Found by review, not by a test** — all three of those. `data-integrity-reviewer` returned **FAIL**
>   (one SEVERE, two MODERATE, four notes) on a diff whose new guard was green. The guard could not see the
>   SEVERE because every recipe step ends with `Tab` — the banner above, in its seventh form: *a recipe's
>   own habits are a precondition too.*
> - **A red that proved nothing, said plainly** — the restored-draft test's first cut typed `0.07` into a
>   box the stop had already sized to `0.07`. `fill` sends no change for an unchanged value, so no volume
>   was typed, and the test failed for an unrelated reason. A throwaway probe logging each step found it;
>   the numbers were changed to `0.04` and the defect was reproduced properly before the fix was trusted.
> - **A flake that was an assumption** — the card-interaction spec assumed two back-to-back pastes are
>   stored in paste order. In the full run the second was stored first. The spec now reads names off the
>   stored rows; whether that ordering is itself worth fixing is on the unscheduled list (SPEC.md §8).
> - **Not red-proofed** — `shared/card-kinds/position.test.ts`; `texts.test.ts`' unknown-balance and
>   159.99-settle cases; the `shownPosition` unit cases; the A5 hint assertion (it sits after the grouping
>   assertion that failed); the query-plan test now explaining the real SQL (green, never mutated).
> - **Cannot see** — a double-click that selects a word opens the card on its first click (D-131); the
>   display-vs-record table checks the recipes in `form-cases.ts` and three dedicated flows, not every path
>   a person can take; D-134's invariant only on rows the spec saves.
>
> **After 11d — D-136, the first report under the sentence added above:**
>
> - **Went red, for its stated reason** — the new double-click case with `[data-prose]` taken out of the
>   selector: it failed on *"a double-click on a word opened the card"* (0 expected, 1 received), and nothing else failed.
> - **Went red, for its stated reason** — the drag case with the selection check removed: it failed on *"a click
>   that ended a selection opened something"*. That proves the reworked drag still guards something only the
>   selection check catches.
> - **A red for another reason, said plainly** — the drag case's first cut ended on the time. The drag
>   selected it, and the closing click on the still-selected time opened nothing (the Chromium behaviour
>   `cardClick.ts` records), so it failed at the final `toBeVisible`. The drag now ends on the hashtag.
> - **Closed** — 11d's *cannot see* above: a double-click on a word no longer opens the card.
> - **Cannot see** — a drag that starts and ends inside the prose is now stopped by `[data-prose]` before
>   the selection check is reached, so no case exercises both on the same click.

Three layers, each with a different job. None of them chases a coverage number.

| Layer | Runs against | Covers |
|---|---|---|
| **Unit** (Vitest) | pure domain functions | money parsing at rounding boundaries, running balance, ordering, `localDay` across the UTC+3:30 date flip (the after-midnight case, where the UTC date is still yesterday) |
| **Integration** (Vitest) | a real temp SQLite file | every repository function, all cascades, every CHECK constraint actually rejecting, orphan-file cleanup |
| **E2E** (Playwright) | the running app | 4 flows only: create a card with a pasted image · edit it · delete an account and verify the cascade · a Result card moving the balance |

Plus one **guard test**: scan the source for float arithmetic on `_minor` identifiers, and for
`switch (kind)` outside the registry. Guard tests are how a rule stays true after the sprint that
wrote it.

### The float guard, and the ten days it did not exist

That paragraph was written on day 1 and was **half true until phase 2**. The `switch (kind)` half
shipped on day 9 (D-062). The float half was never written at all — ten days of green runs on the
rule protecting the one number the app exists to get right, asserted in two documents and checked by
nothing. It is `shared/no-float-money.test.ts` now (D-080), and it covers four suffixes rather than
one: `_minor`, `_scaled`, `_bp`, `_hundredths`, in `snake_case` and `camelCase` both.

Three things about it are worth knowing before touching it:

- **It scans tests**, where D-062 exempts them. The arguments differ. A test naming `RESULT` is
  legitimately *about* RESULT; a test computing an expected value with a float is not a fixture, it is
  §6's "write it by hand first" being violated and then defended by a passing assertion.
- **Exactly one file is sanctioned**, and it is a rule rather than a waiver: `shared/money.test.ts`
  contains `parseFloat` *on purpose*, to show the cent it loses at `1.005`. `shared/price.test.ts`
  deliberately does **not** reproduce that demonstration — one rationale, cross-referenced, rather
  than a second name on the list. Every entry there costs the guard some of its authority.
- **`ts.Node.kind` collides with D-011's lint selectors.** `node.operatorToken.kind === …` trips the
  card-kind rule, which has nothing to do with it. The fix is `operatorOf()`, a named read — not a
  suppression. The next AST-walking guard will hit this; D-062 only escaped it by comparing nothing.

And the limits it does **not** claim are listed in the file itself, in D-062's spirit. The sharpest:
it answers *"is this an integer"* and never *"is this the right integer"*. What holds `shared/risk.ts`
correct is its hand-computed table, one row of which is checked against his broker's own figures.

Write expected values **by hand first**, then make the code produce them. A fixture generated by the
implementation only proves the implementation agrees with itself.

---

## 8. Who writes this document

**One writer: the agent working the day.** Not a second copy kept somewhere else, not a summary
regenerated at the end of a session. This file and the code are edited in the same motion, by
whoever is making the change, while the reason is still in their head.

### The rule

> **Append. Do not rewrite.**
>
> Add a row to §6. Add a paragraph under the section it belongs to. If a whole-file rewrite is ever
> genuinely unavoidable, **re-read the file from disk first and diff against it before writing** —
> not against what you remember it saying, and not against the version you were handed at the start
> of the session.

### Why this section exists at all

On **2026-09-10** a ⚠ banner was added above §6, recording that `day` and `occurred_at` are
independent and had already been got wrong three times in three different disguises. During day 8
this file was rewritten wholesale and the banner was **silently lost**. Nothing failed. No test went
red, no build broke, no reviewer flagged it — because **nothing tests a document.**

That is the whole argument. A deleted function is caught within seconds by a type error or a failing
test. A deleted paragraph is caught the next time someone rediscovers the bug it was warning about,
which on current evidence is the fourth time. **Losing a paragraph here costs more than losing a
function**, precisely because nothing but care is guarding it.

### Written on day 9, and worth recording plainly

This section itself did not exist until today. The banner was restored, and its closing line —
*"see the note under §8"* — pointed at a section that had never been committed: `git log -S"Who
writes this document"` returned nothing. The cross-reference had been dangling since the restore.

Which is the failure mode one level up, and the reason the rule above is phrased as a mechanical
instruction rather than an intention. "Be careful with the docs" is what was already in force when
the banner was lost.

### What belongs here, and what does not

| Goes in `ARCHITECTURE.md` | Goes elsewhere |
|---|---|
| A decision and the alternative it rules out (§6) | What the code does — the code says that, in comments beside it |
| A structural rule and the defect it prevents | A changelog of what was edited; `git log` holds that |
| A recipe for a likely future edit (§3) | Task lists and day plans — `SPEC.md` §8 |
| A trap that has already been fallen into, named | Anything a test could assert instead — write the test |

The last row is the important one. **Prefer a guard test to a paragraph** wherever one is possible:
D-011's lint rule and D-062's AST guard are both this document refusing to rely on itself. What
lands here is what no test can hold — a reason, a rejected alternative, a direction of causation.
