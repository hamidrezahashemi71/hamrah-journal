# OPT-0 — audit and baselines

**Session:** OPT-0, 2026-11-12. **Tree audited:** HEAD `b7affca` (DEPLOY-1). His live journal runs `a66356b`.
**What this session changed:** no product file, no migration. It added `opt/` (dev tooling, outside the guard scans,
typechecked and linted by the gate), one unit test (`opt/harness.test.ts`), `/opt/out/` to `.gitignore`, `opt/out/` to
the eslint ignores, `opt` to `tsconfig.e2e.json`, and this document. Every artefact is under the git-ignored `opt/out/`.
**How to re-run anything here:** `opt/README.md`.

**Safety state, checked first.** `/api/health` on 8787 answered commit `a66356b` with **no `code_root`** and
`data_root = hamrah-journal\data`: the DEPLOY-1 cut-over has not happened, and his journal serves this folder's `dist/`.
So: no `pnpm install`/`add` here, nothing changed in `node_modules`, every audit tool ran through `pnpm dlx` at an exact
version, no `pnpm build` (the client was built into `opt/out/bundle/` by a config that refuses any other folder —
`dist/build.json` still names `a66356b`, 12:11), and every server this session started was its own (fixture copy, a port
none of his or a test run's, connector on port 9, `APPDATA` and every MetaTrader folder inside the run).

---

## The answer in ten lines

1. **The code is not bloated and not slow.** 132,204 source lines (87,899 without comments and blanks) in 1,881 files;
   110,299 test lines. Dead code is **under 0.5 %** of source; token-exact duplication **0.69 %**.
2. **On loopback the app is already fast:** the 30-card day is interactive in **252 ms** (p50 of 10 cold loads), a
   typed character paints in **8.5 ms** (p95 19.5), every API read called alone answers in **< 2.5 ms** (p95; up to
   18 ms while the day's 29 reads queue at load), the loop tick takes **< 1 ms** (floor). No measured hotspot to fix.
3. The real structural cost is **the refetch storm: every write makes the page read 21 GETs again** (two of them
   twice), and flips each read's `loading` on.
4. **The bundle lever is code splitting, not libraries.** One 1,679 KiB file (519 KiB gz). ProseMirror alone is 202 KiB
   and loads with every page; the ten candidates together move **≈ 442 KiB min / ≈ 137 KiB gz (26 %)** out of the first load.
5. **Repetition is structural, not copy-paste:** renamed clones are 7.3 % (much of it literal lists that must stay);
   the refactorable part is in the card-kind forms, card column declarations, loop passes, HTTP handler guards, CSS blocks.
6. **No TanStack library pays its way** by the brief's test (lines deleted vs gz added vs rules): recommendations in §8.
7. Line reductions available are **modest — about 1,300–1,900 source lines (1.0–1.4 %)** across OPT-1 and OPT-4 (§9's
   estimates summed), plus the tests that go with deleted code. Promising more would be inventing a target.
8. Behaviour locks now exist outside the gate: **14 golden files byte-identical** across fresh fixture copies, and a
   **37-shot visual baseline, 0-diff on two consecutive runs**.
9. The biggest "faster" for the work itself is the **gate** (40 min, e2e shards ~2,000 s each) — VERIFY-4's, not OPT's.
10. Proposed order (§9): OPT-1 dead code → OPT-2 split (+ProseMirror) → OPT-3 refetch coalescing → OPT-4 DRY in four
    sessions → OPT-5 rules + splits. Four of the slices need a ruling of yours first (§9, last column).

---

## 1. Inventory

Tracked files only (`git ls-files`; `opt/` itself excluded), `opt/audit/inventory.ts`. "Code lines" drop blank lines
and comments — a third of all source lines are comments or blank, so raw lines overstate code by half again.

| | files | lines | code lines | KB |
|---|--:|--:|--:|--:|
| source (TS/TSX/CSS) | 1,881 | 132,204 | 87,899 | 6,659 |
| tests (`*.test.ts`, `e2e/`) | 834 | 110,299 | 82,023 | 5,930 |
| SQL migrations (never touched) | 67 | 7,963 | — | — |
| Python (connector, research) | 36 + 11 tests | 4,758 + 2,215 | — | — |
| MQL5 (EA, indicator) | 6 + 3 tests | 3,238 + 759 | — | — |

**Largest areas (source):**

| area | files | lines | code lines | test lines |
|---|--:|--:|--:|--:|
| client/features/cards | 230 | 16,027 | 10,268 | 4,066 |
| shared/schemas | 120 | 8,180 | 4,681 | 1,005 |
| server/repository | 88 | 7,539 | 4,511 | 5,095 |
| server/http | 66 | 5,536 | 3,614 | 13,518 |
| server/domain | 83 | 5,455 | 3,688 | 4,613 |
| shared/(root) | 46 | 4,929 | 2,534 | 7,024 |
| client/design | 45 | 3,974 | 2,524 | 1,204 |
| shared/live-guard | 41 | 3,274 | 1,984 | 3,242 |
| client/features/settings | 39 | 2,768 | 2,172 | 293 |
| server/sim | 33 | 2,726 | 1,885 | 3,556 |
| client/features/live-guard | 28 | 2,626 | 1,883 | 773 |
| client/features/journal | 31 | 2,540 | 1,684 | 343 |
| client/features/terminal | 25 | 2,419 | 1,804 | 372 |
| client/app | 39 | 1,991 | 1,176 | 1,190 |

**Feature folders:** 65 under `client/features/`, 947 source files, 58,344 lines. Files per feature: cards 230,
settings 39, journal 31, live-guard 28, terminal 25, accounts 23, sim 23, stats 20; the rest 4–17. The full table, every
area, is `opt/out/audit/inventory.md`.

**The 50 largest source files** are 228–373 lines (full list: `opt/out/audit/inventory.md`). Top 12:
`client/design/tokens.css` 554 · `cards/CardFormFrame.tsx` 373 (the one grandfathered file) · `design/CardShell.module.css`
295 · `cards/risk/RiskFields.tsx` 284 · `playwright.config.ts` 255 · then **ten files at exactly 250** (`server/live/tick.ts`,
`cards/CardList.tsx`, `server/http/terminal.ts`, `server/backup/restore.ts`, `shared/schemas/card-input.ts`,
`journal/DayPanel.tsx`, `cards/risk/useRiskDraft.ts`, `server/repository/cards.ts`, `journal/MonthPage.tsx`,
`server/http/app.ts`). **15 of the 50 sit at 248–250 lines** — packed against the file-length ratchet rather than
naturally sized; each cannot gain a line, which is why features keep spilling into sibling files.

---

## 2. Dead code

knip 6.43.0 (`opt/knip.json`, default and `--production` modes), triaged against `git grep -w` of every name — a
"dead" verdict was kept only when the declaration is the name's only reference. Raw output: `opt/out/audit/knip*.json`,
triage `opt/out/audit/knip-triage.{json,txt}`.

| finding | count | lines | verdict |
|---|--:|--:|---|
| unused files | 3 | — | **all false**: `e2e/health.setup.ts`, `e2e/rtl.setup.ts` are Playwright setup projects (regex `testMatch`); `e2e/seed-definitions.ts` is imported by `health.setup.ts`. The gate config must list `e2e/*.setup.ts` as entries. |
| files reachable only from tests/dev scripts | 56 | — | all intended: `server/test-support/*`, `server/dev/*`, guard scanners, fixtures. None dead. |
| unused dependency | 1 | — | `prosemirror-transform` — imported by no file of ours; pinned on purpose with its siblings (D-964). **Ruling**: keep, or move the pin to `pnpm.overrides`. |
| dead declarations | 58 | ≈ 100 | 45 are one-line unused type aliases (`shared/schemas/*`: `DayFactsV1…V10`, `Id`, `LocalDay`, kind payload types…); 8 functions: `useOnDayChanged` (client/app/dayChanged.ts:30, 11 lines), `listMissedPlans` (repository/plan-missed.ts:105), `listQualityLabelsOfDay`, `nextAckOf`, `countTagsOfAccount`, `countDayContexts`, `stopSimEngine` (client), `SYNTHETIC_STOP_DEALS` (test-support). |
| alive only because a test imports it | 31 | ≈ 220 | **mixed — check each**: test oracles that must stay (`UNTRACKED_FIELDS`, executor `parseRequest`/`formatAck`/`formatHeartbeat` — what the EA writes; `e2e-root` helpers) vs code whose production caller is gone (`listCardsByMonth`, `listDayWatches`, `countAlerts`, `countDayReviews`, `viewColumns`, `openRiskOf`, `quoteEntryText`, `readReveals`, `isCardKindId`, `scenarioSeedOf`, `fullyWatchedDays`). Delete the second group with its tests. |
| needless `export` (used only in its own file) | 767 | 0 | no lines to gain; for the gate use knip's `ignoreExportsUsedInFile: true` rather than 767 one-word edits. |
| redundant re-exports | 49 | ≈ 49 | e.g. `server/repository/cards.ts:74`, `shared/schemas/day-facts.ts:52-54` re-export names nobody imports from them. |
| same name, two declarations | 82 | — | 26 with no other use in their own file — **duplicated types/constants**, a DRY signal for §3: `RiskInputMode` (shared/schemas/primitives.ts **and** cards/risk/types.ts), `DamagedBackup` (server/backup/catalog.ts and client/features/backup/api.ts), `BREACH_PCT` (live-guard prop.ts and prop-drawdown.ts), `PlanFact`/`PlanState` (day-facts.ts and plan-fact.ts), `ORDER_TYPES`. |

**CSS-module classes** (`opt/audit/css-modules.ts`, 138 modules, 1,009 classes): **4 unread** —
`Settings.module.css` `.body` `.page`, `AccountForm.module.css` `.error`, `SimShell.module.css` `.form`. 37 more are in
modules indexed by a value (`styles[variant]` — Button sizes, Money tones, mood tones): variant maps, not dead.
0 modules imported by nothing.

**Locale keys** (`opt/audit/locale-keys.ts`, parsed with the TypeScript compiler, never run; 90 pairs, 2,497 keys):
**5 unused** in both `en.ts` and `fa.ts` — `plan-executor.dry`, `ai-chat.makePlan`, `live-guard.telegramTest`,
`survive.rules.stripHint`, `day-review/close.noExit` (each confirmed by search). 220 "weak" are enum-keyed tables read
by value (`side.LONG`, `reasons.TWO_TRADES`): not dead.

**Unreachable routes:** none. All 190 `/api` routes have a caller: a pattern pass flagged 22, and every one is called
through an aliased RPC root (`const routes = api.api['wait-tasks']`, `routes.order.$put`) or a page-local typed client
(`edge-health/api.ts`, `sim-engine`). All 9 client route names are produced (`played` only on the simulator's page).

**Code kept for retired features:** one — `server/dev/backfill-level-moves.ts` (132 lines) and its `moves:backfill`
script, a one-time backfill handed over with migration 0034 (queue, WRAP-3's trade level moves, DONE 150c5a6). **Ruling**: delete, or keep
for a journal restored from a pre-0034 backup. Kept on purpose and *not* retired: `shared/definitions-before-0027.ts`,
`shared/settings-before-0029.ts`, `server/test-support/cards-before-0026.ts` (restore of older backups and migration
tests); the `#/backups` address (old bookmarks land on Settings › Backup, D-437); `server/dev/sigc-shadow/` (SIG-C research
harness, live); the shadow passes (SIG-A research, live).

**Total deletable in OPT-1: ≈ 400–550 lines** (dead ≈ 100, the dead half of test-only ≈ 120 plus their tests,
re-exports ≈ 49, locale 10, CSS ≈ 20, `moves:backfill` 132 if ruled). Small — and the reason to do it is the gate
check that keeps it at zero, not the lines.

---

## 3. Duplication

jscpd 5.4.2 (`opt/jscpd.json`: 8 lines / 60 tokens, TS/TSX/CSS, tests and fixtures excluded; migrations excluded).

| pass | clones | duplicated lines | share |
|---|--:|--:|--:|
| **exact** (the brief's definition) — source | 59 | 890 | 0.69 % |
| exact — unit/integration tests and e2e | (reported apart, not judged) | | |
| **renamed** (identifiers and literals normalised, Type-2) — source | 571 | 9,393 | 7.3 % |
| **similar functions** (normalised syntax trees ≥ 0.85, Type-3) | 11 | 141 | 0.1 % |

The renamed pass is inflated by literal lists that are meant to be explicit (column-name lists match themselves shifted
by a line; `CardRowSchema.omit({...})` lists; backup table lists). Read it as "where the shapes repeat", not as lines to
delete. By area, renamed: `shared/schemas` 853 · `client/features/cards` 688 · `shared/card-kinds` 536 ·
`server/repository` 324 · card-kinds↔schemas 318 · `server/http` 311 · `client/features/settings` 220 ·
cards↔journal 180 · accounts↔live-guard 179.

**Structural repeats measured directly:** `server/http` has 95 `zValidator` uses, **80 `{ error: 'not found' }` 404s**,
13 of them the identical `getAccount(db, id) === null` guard; `server/repository` has 498 `.prepare(` and 70
`Schema.parse(row)` row mappers; `shared/schemas` has 25 `backup-*.ts` shape files (1,456 lines) with one shared
issue-collecting skeleton; the client has 56 `api.ts` files (2,296 lines).

**The top 30 exact clones, grouped, each with the helper that replaces it — or why it stays:**

| # (rank) | lines | where | helper / verdict |
|---|--:|---|---|
| 1, 2, 5 | 113 | `shared/card-kinds/trade.ts:55-140`, `position.ts:48-73` ↔ `shared/schemas/card.ts:79-174` | **Replace.** The trade and position columns (with their doc comments) are declared twice. Compose `CardRowSchema` from the kinds' column shapes (`POSITION_COLUMNS`, the trade columns) so each column is declared once. Medium risk: the schema is the source of truth; data-integrity-reviewer. |
| 3 | 31 | `server/repository/card-columns.ts:39-69` ↔ `shared/card-revisions/fields.ts:36-41` | **Stay apart.** `UNTRACKED_FIELDS` is a test oracle (only tests read it): an oracle derived from the list it checks proves nothing. |
| 8, 9, 14, 19, 21, 27, 28 (+33, 41, 54) | ≈ 160 | `cards/kinds/{plan,trade,result,analysis,live,balance}/Form.tsx`: validate with `fieldErrors`, then `<CardFormFrame card day definition images formError buildPayload onSubmit>` | **Replace** with `useKindForm(definition, schema)` returning `{errors, validate}` and a `frameProps` spread. Low risk; the registry stays the only place that knows kinds. |
| 12, 25, 26, 29 (+47, 48) | ≈ 85 | `server/{breakouts,edge-health,plan-conditions,signals}/pass.ts`: `tick(){ if (busy) return; busy = true; void look().catch(report).finally(...) }` | **Replace** with one `singleFlight(look, report)` in `server/live/` (D-386's no-overlap rule, written once). Low risk. |
| 7 (+56, 57) | ≈ 43 | `server/terminal/connector.ts:110-134 ↔ 166-185`, `bars-source.ts`, `live-source.ts`, `quote-source.ts` | **Replace** with one `readConnector(path, map)` (absent / 503 / conversion → states). Low–medium (D-241's states must stay exact). |
| 15 | 18 | `client/features/terminal/api.ts:56-73 ↔ 123-136` | **Replace** in OPT-3's data layer: one `postRefusable` for "ok or a refusal with its own words" (D-272). |
| 18 | 17 | `server/repository/card-link.ts:103-119 ↔ 128-134` | **Replace**: one `setLink(column)`. Low. |
| 10 | 20 | `client/features/live-guard/ceilingText.ts ↔ propText.ts` | **Mostly stays**: the shared part is imports, a doc comment and a type alias; one `figureOr(measured, key)` helper at most. |
| 31 | 12 | `accounts/AccountsPage.tsx:83-94 ↔ ArchivedPage.tsx:41-51` | **Replace**: one `AccountRows`. |
| 37 | 12 | `server/ai/key-store.ts ↔ server/executor/token-store.ts` | **Replace**: one `secretFile(path, schema)` (written beside, then renamed). Medium: secrets (D-553). |
| 4, 6, 11, 13, 16, 17, 20, 22, 23, 24, 30, 32, 35, 36, 38, 39, 40, 43, 44, 45, 46, 49, 51, 52, 53 | ≈ 330 | CSS blocks repeated across modules: Routine ↔ ContextAsk (slide, choice, foot — 60 lines), HeaderMenu ↔ MoodControl ↔ CardShell (Radix menu content), page/body shells (Accounts, Settings, Lessons, Stats, Terminal), readouts, form actions, fieldset groups | **Replace** with `client/design` primitives or `composes:` from a shared module, area by area (UI_DESIGN_SYSTEM.md DS-1 already says components over ad-hoc CSS). Low–medium: the visual baseline is the net. |
| 58, 59 (+ similar 16L, 12L) | ≈ 40 | `shared/schemas/backup-*.ts` issue collectors | **Replace**: one `collectIssues(rows, check)` skeleton; plus `referenceIssues(backup)` in `backup.ts`, where the card→account map is built 8 times. Issue order is asserted (restore-links test). |
| 55 | 9 | `server/http/day-context-routes.ts ↔ day-mood-routes.ts` | **Replace** with the account guard below. |

**Beyond the exact clones (from the structural counts):** a `withAccount` middleware for the 13 identical (and ~60 similar)
"account or 404" guards in `server/http`; one `rowsOf(schema)` for the per-table repository modules of identical shape
(`day-contexts.ts` ↔ `day-moods.ts`, recorded ↔ settling cards). **Stay apart:** Zod schemas that look alike but describe
different data — a shared builder would hide which columns a table has, the one thing D-002's hand-written SQL keeps visible.

---

## 4. Structure

dependency-cruiser 18.7.0 (`opt/depcruise.json`, type-only edges kept apart, tests/fixtures/test-support excluded;
1,854 modules). Report: `opt/out/audit/graph.md`.

| rule | edges | type-only | reading |
|---|--:|--:|---|
| shared → client/server | **0** | | the split holds |
| domain → http | **0** | | |
| domain → repository/db | 3 | 3 | type-only (`rb-check`, `sync-plan`): harmless |
| repository → domain | 2 | 0 | `repository/live-cards.ts → domain/ordering.ts`, `repository/scenario-groups.ts → domain/scenario-group.ts`: pure helpers, move to `shared/` |
| db → upward | 3 | 0 | CLIs living in `server/db` (`migrate-cli`, `rb-check-cli`): entry points, fine |
| **server → client** | 3 | 0 | `server/live/telegram-text.ts` imports `client/app/locale/words.ts`, `client/features/live-guard/alertText.ts` and its locale — the Telegram message reuses the screen's sentences. Move `alertText` + guard words to `shared/` (OPT-5). |
| client/app → features | 37 | 0 | 22 are `App.tsx` composing pages and providers (natural); the rest: `routes.ts → journal/month.ts, settings/categories.ts`, **`useRoute.ts → features/sim/dateVeil.ts`**, `chooseLanguage.ts → settings/telegram/api.ts`, `Preferences.tsx → sim-switch/ModeSwitch.tsx`, `Sidebar.tsx` → 11 feature locales/apis |
| feature → another feature | 627 | 51 | no feature has a public surface; `cards` is the hub (journal→cards 28, calculator→cards 15, ai-chat→cards 11, day-sync→cards 9; cards→note-editor 9, →settings 8, →scenarios 7, →reminders 7) |
| cycles | 34 paths | 17 | ~15 clusters: `client/app` locale (errors ↔ useWords ↔ words); **cards/risk** (locale/en → positionRules → kinds/types → fold/CardSummary → risk/locale, 9 paths); CardFormBody ↔ CardFormDialog; LessonForm ↔ LessonFormHost; RoutineFlow ↔ RoutineRow; ceilingCap ↔ sizingAnswer; server: morning-pack ↔ morning-prep, executor day-facts ↔ service, **live/mount ↔ tips/mount**, repository card-refusals ↔ cards ↔ card-build/card-writing/deleted-cards; sim boot ↔ instance-side; shared: ai/evening ↔ schemas/day-review, day-sync plan-links/propose-helpers/proposal, live-guard evaluate ↔ r10-r12-pyramid ↔ sizing-status |

**Highest fan-in (runtime):** `client/app/locale/useWords.ts` 271 · `client/design/index.ts` 184 ·
`shared/schemas/primitives.ts` 145 · `client/app/useResource.ts` 111 · `shared/time.ts` 107 · `shared/card-kinds/index.ts` 93 ·
`shared/price.ts` 82 · `server/repository/accounts.ts` 66 · `client/app/locale/isolate.ts` 66 · `shared/broker-day.ts` 62 ·
`server/repository/cards.ts` 50 · `shared/money.ts` 47 · `client/app/dayChanged.ts` 47 · `client/design/locale/index.ts` 45 ·
`client/features/cards/time.ts` 44 · `shared/instrument-definition.ts` 43 · `server/repository/instruments.ts` 41 ·
`server/repository/card-visibility.ts` 38 · `client/features/cards/risk/format.ts` 35 · `shared/risk.ts` 33.

**Highest fan-out (runtime):** `shared/schemas/backup.ts` 48 · `server/live/mount.ts` 46 · `server/backup/export.ts` 44 ·
`client/app/App.tsx` 35 · `client/features/cards/CardList.tsx` 35 · `journal/MonthPage.tsx` 32 · `journal/DayPanel.tsx` 32 ·
`cards/kinds/index.ts` 30 · `server/http/app.ts` 28 · `server/http/day-attachments.ts` 28 · `cards/kinds/plan/Form.tsx` 28 ·
`server/live/tick.ts` 28 · `live-guard/AlertStrip.tsx` 27 · `sizing/SizingPanel.tsx` 27 · `server/backup/restore.ts` 26 ·
`routine/RoutineFlow.tsx` 26 · `settings/blockViews.tsx` 26 · `server/http/day-review-input.ts` 25.

**Modules doing more than one job** — read in full, line ranges checked (detail: `opt/out/audit/modules.md`):

| module | lines | jobs | split | pinned by |
|---|--:|--:|---|---|
| server/live/mount.ts | 239 | 4 | `mount-routes.ts`, `loop-passes.ts`, `pass-stamps.ts`; hoist `guardStatus` (written 4×) | pass order = tick order; pass names (lazy-start test) |
| server/live/tick.ts | 250 | 6 (inside `judge`, 116 lines) | `guard-facts.ts`, `store-judging.ts`, `watching-status.ts`; `createGuard` stays the orchestrator | order is load-bearing; tick.ts is a canary in two guard tests; data-integrity-reviewer |
| server/domain/day-export/markdown.ts | 247 | 4 | `context-text.ts`, `review-text.ts`, `card-text.ts`; `DayExport` type to its own file | day.md golden |
| client/features/cards/CardFormFrame.tsx | 373 | 5 | `useCardSubmit.ts`, the save chord, `images/pasteImages.ts` | GRANDFATHERED ceiling (lower it in the same change) |
| client/features/cards/CardList.tsx | 250 | 3 | `CardRow.tsx` (the 93-line row callback) | `data-card-id` (e2e) |
| client/features/sizing/SizingPanel.tsx | 241 | 2 | `SizingResult.tsx` | `read-only.test.ts` scans the folder |
| client/app/useResource.ts | 117 | 2 | `unwrap` to its own file, re-exported (55 importers) | — |
| client/app/App.tsx | 213 | 4 | `useLanding.ts`, `useSidebarState.ts`, `RouteView.tsx`, `AppProviders.tsx` | provider order |
| client/features/journal/MonthPage.tsx | 250 | 4 | `useMonthKeymap.ts`, `MonthToolbar.tsx`, `MonthDialogs.tsx` | DOM order (e2e) |
| client/features/journal/DayPanel.tsx | 250 | 4 | `DayWidgets.tsx`, `ReadStatus.tsx`, `DayCards.tsx` (fragments) | outer div `{...panel}` + ref (once turned 18 e2e red) |
| server/backup/export.ts | 249 | 2 | `take-if-changed.ts`; one `resultOf()` for a result built twice | ~40 tests import it |
| shared/schemas/backup.ts | 248 | 2 | `backup-references.ts` | issue order asserted |

Every one of these splits **moves** lines; none deletes many. They belong to OPT-5, and each pays only where it lets the
next feature land without spilling (the ten files at 250).

---

## 5. Bundle

The OPT build (`opt/vite.opt.config.ts` — `vite.config.ts` itself with source maps, into `opt/out/bundle/`) equals
production: **one JS file 1,719 kB = 1,679 KiB minified, 536 kB = 519 KiB gz**; CSS 137 kB (23 kB gz); 3 fonts 153 kB.
source-map-explorer 2.5.3 attributes 99.1 % of the JS. KiB below; gz per group is the file's gz ratio (0.309) applied — an
estimate, OPT-2 measures real chunks. Script: `opt/audit/bundle.ts`.

| package family | KiB min | ≈ KiB gz | | our code by feature | KiB min | ≈ KiB gz |
|---|--:|--:|---|---|--:|--:|
| react + react-dom | 214 | 66 | | client/features/cards | 166 | 51 |
| **prosemirror** (view 96, model 44, transform 31, state 12, commands 7, history 6, …) | **202** | **63** | | client/features/live-guard | 61 | 19 |
| radix (+ floating-ui, scroll lock) | 110 | 34 | | client/features/settings | 54 | 17 |
| zod | 85 | 26 | | client/features/terminal | 51 | 16 |
| hono (RPC client) | 5 | 1 | | shared/schemas | 47 | 15 |
| **packages total** | **616** | **190** | | **our code total** | **1,048** | **324** |

**What a route split moves out of the first load** — the modules (and package families) the entry can no longer
reach once each candidate's roots become `React.lazy` boundaries:

| candidate (roots) | modules | KiB min | ≈ KiB gz |
|---|--:|--:|--:|
| settings page (`SettingsCategories.tsx`) | 87 | 104.1 | 32.2 |
| stats page | 25 | 28.2 | 8.7 |
| terminal page | 17 | 21.3 | 6.6 |
| day-review (`DayReview`, `ReviewFacts`, `CarryOver`) | 14 | 20.6 | 6.4 |
| ai-chat (`ChatLauncher`, its two settings blocks) | 16 | 15.6 | 4.8 |
| SIM shell (`SimShell`, `TransportBar`) | 14 | 14.0 | 4.3 |
| lessons page | 7 | 8.8 | 2.7 |
| read-screen (`FormatBar`, `ReadLayer`) | 12 | 8.6 | 2.7 |
| archived accounts page | 1 | 1.4 | 0.4 |
| **note-editor + ProseMirror** (`NoteEditor.tsx`) | 5 | **210.1** | **65.0** |
| **all ten together** | 204 | **441.7** | **136.6** |

**First load after all ten: ≈ 1,237 KiB min / ≈ 383 KiB gz** (−26 %). Why ProseMirror is eager today:
`cards/kinds/note/Form.tsx` imports `NoteEditor.tsx` directly and the registry loads every kind's form; the other
note-editor helpers it imports (`autosave`, `draftText`) take `doc.ts` as a type only, so the lazy boundary is the
`NoteEditor` component alone. NOTE-1A's reason for loading it eagerly (no keystroke lost while it loads) is OPT-2's to
meet with a preload on idle and on the #note button's hover/focus.

**Fonts:** three Vazirmatn woff2 (Regular, Medium, SemiBold) 50.7 + 51.1 + 51.0 kB, `font-display: swap`, not preloaded,
fetched only when a weight is first used. A variable Vazirmatn (one file for all weights) would save ≈ 40 kB; on loopback
the gain is not measurable. **Not proposed.**

**Risk the split brings:** `sw.js` caches nothing, so a tab left open across a release asks for chunk names the rebuilt
`dist/` no longer has — OPT-2 needs a "chunk failed to load → reload once" handler, and its e2e proof.

---

## 6. Runtime baselines

`node opt/baseline/run.ts` (+ `memory.ts`), on a fresh copy of the fixture journal (§7), the production page from
`opt/out/bundle`, real clock, guard off, Farsi, dark, 1280 px, headless Chromium. Two runs back to back; the second is a
spread check, not a gate. Files: `opt/out/baseline/*.json`.

| measure | run 1 (12:20 UTC) p50 / p95 | run 2 (12:23 UTC) p50 / p95 | n |
|---|--:|--:|--:|
| **cold load → day view interactive** (30 cards drawn and «#plan» pressable; MutationObserver, first frame it is true) | **252.1 / 261.2 ms** | 252.5 / 259.3 ms | 10 each |
| blocking time before it (long tasks over 50 ms) | 32 / 39 ms | 30 / 34 ms | 10 |
| DOMContentLoaded | 104.6 / 112.4 ms | 105.5 / 109.6 ms | 10 |
| JS heap at interactive | 19.6 MB | 19.6 MB | 10 |
| requests to load the day | 29 | 29 | |
| **typed character → next frame** (plan form body, 60 ms between keys) | **8.5 / 19.5 ms** | 12.2 / 19.2 ms | 50 each |
| **one write (#note, Ctrl+Enter) → GETs it causes** (started within 1.5 s of the save's answer) | **21 / 21** | 21 / 21 | 5 each |
| … and the span until the last of them answered | 58.4 / 69.5 ms | 57.7 / 63.2 ms | 5 |
| requests while the day sits idle, 20 s | **0** | 0 | |
| API, called alone ×50, the ten busiest reads — slowest p50 / p95 | 1.8 / 2.4 ms | 1.8 / 2.5 ms | 500 |
| API in the session — slowest p95 (queueing behind the load's 29 reads) | 18.2 ms (`open-plans`, `plan-proposals`, `scenarios`, `days/:day`) | 18.2 ms | |
| `GET /api/stats/accounts/:id` (stats page, once) | 27.6 ms | 27.8 ms | 1 |
| loop tick, passes only (guard off) | 0.8 / 1.1 ms | 0.7 / 1.2 ms | 50 |
| loop tick, guard on, dead connector | 1.0 / 2.5 ms | 1.1 / 2.4 ms | 10 |

A third run, of the scripts exactly as committed (12:57 UTC), agreed: ready 253.4 / 273.2 ms, 21 GETs per write, typing
6.3 / 19.1 ms.

**The 21 GETs of one write:** `tips/today` ×2, `news-days/:id` ×2, `day-mood/today`, `day-mood/days/:day`,
`day-context/days/:day`, `day-context/today`, `live/alerts`, `live/guard-settings`, `accounts/:id`, `months/:month`,
`days/:day`, `open-plans`, `scenarios`, `plan-proposals`, `instruments`, `terminal/reconciliation`, `clock-notice`,
`reminders`, `day-review/days/:day`. On its face a #note changes none of instruments, scenarios, plan proposals,
terminal reconciliation, guard settings or the clock notice; they are re-read because the announce has no scope.
OPT-3 must prove each such "cannot" before it scopes anything (priority 2).

**Reading it:** the app is fast where it is used; nothing here is a bottleneck a person feels. Typing stays inside one
frame (p95 19.5 ms against 16.7 ms a frame — the p95 is one slow frame, not lag). **The one number worth moving is the
write echo: 21 GETs per write** — `tips/today` and `news-days/:id` twice each, and `useMonthData`'s nine reads — each
flipping its `loading` on, so DayPanel shows its "loading" line and disables DayControls for the ~60 ms (§4,
`useResource`). That is OPT-3's target.

**Loop tick** (in-process `composeJournal`, the loop handed over instead of armed): passes only p50 **0.8 ms**
(p95 1.1); with the guard on against the dead connector p50 **1.0 ms**. **A floor, not the live cost:** no MetaTrader
behind it, so the guard reads and judges nothing. The live cost needs a replay connector (scope-warden: not built).

**Memory after 30 minutes** (`memory.ts`, alone, sampled every 2 minutes; server with the guard **on** against the dead
connector; the day view open and idle, Farsi, dark):

| minute | server working set / private | page JS heap | DOM nodes | JS listeners | requests since load |
|--:|--:|--:|--:|--:|--:|
| 0 | 185 / 189 MB (start-up) | 17.5 MB | 2,204 | 1,384 | 29 (the load) |
| 2 | 120 / 116 MB | 14.0 MB | 2,049 | 1,514 | 34 |
| 10 | 121 / 117 MB | 11.3 MB | 2,049 | 1,012 | 50 |
| 20 | 123 / 119 MB | 16.3 MB | 2,049 | 2,056 | 70 |
| 30 | **126 / 122 MB** | **15.1 MB** | **2,049** | 1,774 | 90 |

Page: no growth — the heap and the listener count saw-tooth with the collector (11–17 MB, 1,012–2,317), DOM nodes flat.
Server: **+6 MB over 28 minutes after settling** (≈ 0.2 MB a minute) — too small to call a leak in half an hour, and
worth one multi-hour run on the real loop before OPT-6 is closed. The idle page makes **≈ 2 requests a minute** on a
timer slower than the 20-second idle window above (61 in 30 minutes).

**Gate** (`pnpm verify`'s own history, the last complete run 2026-11-12 11:29): total **2,438 s**; typecheck 40, lint 81,
unit 40, integration 230, e2e shards 2,044 / 1,868 / 1,945 / 1,942 s (parallel). The e2e leg is 84 % of the wall time.

**What these baselines do not measure:** his real journal's volume (months of cards: the month read grows with it), a
live connector, a second monitor's paint cost, or Chrome with extensions. A slice reports before/after on the same fixture,
back to back — never against these absolute numbers on another day: this machine has measured the same HEAD's
integration stage at 128 s and 206 s two hours apart.

---

## 7. Behaviour locks — "no change in appearance or behaviour"

**(a) Visual baseline** — `opt/visual/`, its own Playwright config (own `testDir`, `*.opt.ts`), never run by the gate.
Scope-warden's cut: the 30-card day, an empty day, stats and Settings › Account at **2 themes × 2 languages × 1280/390 px**
(32 shots), plus accounts, archived, terminal, lessons and not-found at 1280 dark Farsi (5) — **37 shots, full page**.
Server on the frozen clock (`opt/lib/frozen-clock.ts`), page on `page.clock.setFixedTime`, harness pins
(`e2e/harness-pins.ts`), service worker blocked. **0-diff on two consecutive runs.** One finding: the very first capture
of `settings-account-dark-fa-390` caught a 57-pixel anti-aliasing difference in a native `<select>` (cold font cache);
re-taken, stable since. Protocol: baseline = update, then compare, re-take any shot that differs consistently.

**(b) Golden files** — `node opt/golden/run.ts [--check]`, on a fresh fixture copy, frozen clock: the 30-card day's
package (`day.md` 244 lines, `trades.csv`, a manifest of every file with sha256), every analytics CSV + `DATA_DICTIONARY.md`
+ `schema_version.txt`, the newest backup's `journal.json` + manifest, and the route inventory (315 routes, **identical to
`server/start/routes.frozen.json`**). **14 files, byte-identical across fresh copies.**

**(c) The existing gate** — typecheck, lint, unit, integration, e2e (4 shards), unchanged.

**What none of the three catches** (one page, as cut):
- **Interaction looks.** Hover, focus rings, open menus, dialogs, tooltips, toasts, drag-and-drop, paste — e2e tests
  their behaviour, nothing pictures them. Modals and the read screen are not in the visual matrix.
- **Motion and timing.** Screenshots disable animation; autosave intervals, debounce, toast timers and the loop's cadence
  are checked only where a test asserts them.
- **States the fixture lacks.** Empty journal, server down, refusals, the simulator's page, live MetaTrader (positions,
  #live cards, guard alerts with a connector), Telegram, the executor's and indicator's files, AI answers.
- **Screens outside the cut matrix.** The other six Settings categories; light/English/390 px for accounts, archived,
  terminal, lessons.
- **Volume.** About 40 cards; scale-dependent behaviour (a month read on his real journal) is not exercised.
- **Performance and memory.** Baselines are measured, never gated.
- **The release path.** `release.ps1`, the live checkout, the service worker, a tab open across a release.
- **Clock edges.** Midnight–03:30 (yesterday's day), the broker rollover — only their unit tests.
- **Other languages' code.** The Python connector and the MQL EA/indicator have their own tests, outside these locks.

---

## 8. Library candidates

The brief's one test: **lines of ours it deletes vs gz bytes it adds vs rules it touches.** Sizes measured, not quoted:
each library installed at an exact version ≥ 2 weeks old **in a scratch folder outside the repository**, a minimal
realistic use bundled with esbuild 0.28.2 (minified, ESM, React external), gzip -9.

| candidate | version | adds (min / gz) | ours it would delete | rules it touches | recommendation |
|---|---|--:|---|---|---|
| TanStack Query (vs `useResource` + `DAY_CHANGED`) | 5.105.0 | 34.4 / **10.2 KiB** | `useResource.ts` 117 + `dayChanged.ts` 39 + 22 refetch options ≈ **150 lines**; the 56 `api.ts` files (2,296 lines) stay as query functions; 81 call sites change shape (query keys: about as many lines); 103 `announced(` sites become `invalidateQueries` | **SPEC §2** (no state-management library), CLAUDE.md stack table, D-036 ("no cache: every read honest") — needs your explicit ruling | **No.** Net ≈ −100 lines for +10 KiB gz and a rule overturned. What it would buy — de-duplicating identical reads, keeping data while re-reading — is ≈ 30 lines inside `useResource` (OPT-3). |
| TanStack Router (vs `useRoute`/`routes.ts` + `React.lazy`) | 1.170.46 | 77.5 / **27.9 KiB** | `routes.ts` ≈ 140, `useRoute.ts` 40, App's route ternary ≈ 30 ≈ **210 lines** (+ 6 route test files); about 150 lines of route definitions come back; the SIM date veil (D-759) must be re-made in its terms | stack table ("no X" spirit), D-367's total map of route names | **No.** +28 KiB gz is 20 % of what OPT-2 removes; `React.lazy` splits routes with zero dependencies. `routes.ts`'s own header says when to take a router — nested routes or loaders — and neither exists. |
| TanStack Virtual | 3.14.23 | 33.4 / **10.1 KiB** | 0 today | — | **No.** Gated on a measured slow feed; the 30-card day is interactive in 252 ms and types in one frame. Re-measure on his busiest real day only if he reports scroll lag. |
| a date library (date-fns) | 4.4.0 | 22.6 / **6.9 KiB** (typical subset) | ≈ 0–50: dates are already `Intl` (8 formatters; Jalali via Intl's Persian calendar); `shared/broker-clock.ts` (203 lines) is broker-offset logic no library knows | money/date rules (CLAUDE.md 1, 3) unchanged | **No.** |
| a form library (react-hook-form) | 7.91.0 | 37.5 / **13.5 KiB** | maybe ≈ 300 across the kind forms, by rewriting every form (drafts in `localStorage`, risk recompute, Radix selects, Zod `fieldErrors`) | composition rule 12; UX rule 4 (drafts survive a reload) | **No.** The repetition is in the frame wiring, which a local `useKindForm` removes for nothing (§3). |
| what §3 points to | — | — | — | — | **No new dependency.** The account guard is Hono's own `createMiddleware` (Hono is already here); the rest are local helpers. |

Default per the brief — "if the numbers are not clearly in favour: do not add" — holds for all five.

---

## 9. Ranked slices, targets, and the inputs asked for

### Ranked slice list

Ordered by measured value against risk. Line estimates are source lines (tests that go with deleted code go too).
"Ruling" = a rule in CLAUDE.md/SPEC, or a behaviour, that only you can change.

| rank | slice | area | what changes | est. source lines | est. effect on the baselines | risk | ruling? |
|--:|---|---|---|--:|---|---|---|
| 1 | **OPT-1 dead code out** | repo-wide | the 58 dead declarations; the dead half of the 31 test-only ones with their tests; 49 re-exports; 5 locale keys ×2; 4 CSS classes; `moves:backfill`; then **knip in the gate** (config: `e2e/*.setup.ts` as entries, `ignoreExportsUsedInFile: true`) | −400 to −550 | none (tree-shaking already drops client dead code) | low | **yes**: `moves:backfill` and `prosemirror-transform`; knip as a devDependency only after the cut-over |
| 2 | **OPT-2 route split + ProseMirror** | client/app, note-editor | `React.lazy` + `Suspense` for the ten candidates; preload on idle and on hover/focus (NOTE-1A's no-lost-keystroke); one vendor chunk; a "chunk failed → reload once" handler | +40 to +80 (the gain is bytes) | first-load JS **1,679 → ≈ 1,237 KiB min, 519 → ≈ 383 KiB gz**; day view ready: measure (estimate −20 to −50 ms of parse) | medium: a fallback can flash on a first visit; a tab open across a release | **yes**: a momentary fallback on first open of a page is a change in appearance |
| 3 | **OPT-3 refetch coalescing** | client/app + the announcers | `useResource`: one request per identical read per announce; keep data while re-reading instead of flipping `loading`; optionally a scope on `announceDayChanged` so a #note write does not re-read instruments, scenarios, terminal reconciliation, guard settings | −20 to +40 | write echo **21 → ≤ 19** (duplicates only) or **≤ 12** (with scopes); no "loading" flash after a save | medium: a scope too narrow shows stale data (priority 2) | **yes**: D-036 ("every read honest") if scopes are taken; the end of the loading flash is a visible change |
| 4a | **OPT-4 DRY — cards** | client/features/cards, shared/card-kinds | `useKindForm` + frame props for the six kind forms; each card column declared once (`CardRowSchema` composed from the kinds' shapes) | −250 to −350 | none | medium: the row schema is the source of truth → data-integrity-reviewer | no |
| 4b | **OPT-4 DRY — server** | server/http, live, terminal, repository, ai/executor | `withAccount` middleware (Hono's own) for the account-or-404 guards; `singleFlight` for the loop passes; `readConnector`; `setLink`; `secretFile`; `rowsOf` for identical per-table modules | −250 to −400 | none | low–medium | no |
| 4c | **OPT-4 DRY — shared/schemas** | shared/schemas | `collectIssues` for the 25 backup shape files; `referenceIssues` with one card→account map (built 8× today); the duplicated types (`RiskInputMode`, `DamagedBackup`, `BREACH_PCT`, `PlanFact`/`PlanState`, `ORDER_TYPES`) declared once | −150 to −250 | none | medium: issue order asserted; backups | no |
| 4d | **OPT-4 DRY — CSS** | client/design + ~20 modules | the repeated blocks (Routine↔ContextAsk, the menu content, page shells, readouts, form actions, fieldsets) as design primitives or `composes:` | −200 to −330 CSS | CSS −3 to −6 KiB | low–medium (the visual baseline is the net) | no |
| 5 | **OPT-5 structure** | server/live, cards, journal, app; the rules | dependency-cruiser in the gate with today's violations as its baseline (server→client 3, repository→domain 2, 34 cycle paths, app→feature 37), then fewer each slice; move `alertText` + guard words to `shared/`; the 12 splits of §4 | ≈ 0 (moves) | none | medium: tick/mount order is load-bearing; data-integrity-reviewer on tick.ts | **yes**: the devDependency (after the cut-over), and what counts as a feature's public surface |
| 6 | OPT-6 hotspots | — | **nothing measured slow.** No virtualisation, no memoisation pass, no index work is justified by these numbers. Keep it as "re-measure on his real journal" | — | — | — | — |

**Not an OPT slice, but the biggest "faster" in sight:** the gate is 2,438 s and 84 % of it is e2e. That is VERIFY-4's
(and VERIFY-3c's one parsed tree for the whole-tree scans), not this track's.

### Proposed targets for the track (from the numbers, not invented)

| measure | today (b7affca) | target | after |
|---|--:|--:|---|
| source lines (raw / code) | 132,204 / 87,899 | **−1,300 to −1,900 raw** (−1.0 % to −1.4 %) | OPT-1 + OPT-4 |
| knip: unused files / deps / dead exports (with `ignoreExportsUsedInFile`) | 0 / 1 / 58 (+ 49 re-exports, 31 test-only) | **0 / 0 / 0, held by the gate** | OPT-1 |
| first-load JS, min / gz | 1,679 / 519 KiB | **≤ 1,250 / ≤ 390 KiB**; total JS not up by more than 2 % | OPT-2 |
| day view interactive, p50 | 252 ms | **no regression; ≤ 230 ms** if OPT-2's parse saving shows (it must show ≥ 10 ms, or OPT-2 is bytes only) | OPT-2 |
| GETs per write | 21 (2 duplicated) | **0 duplicates; ≤ 12 with scopes** | OPT-3 |
| exact duplication | 0.69 % | **≤ 0.4 %** | OPT-4 |
| server→client edges / repository→domain / cycle paths | 3 / 2 / 34 | **0 / 0 / ≤ 10** | OPT-5 |
| typing p95 · API p95 in session · tick floor | 19.5 ms · 18 ms · 1.1 ms | **hold** (no regression) | every slice |
| goldens · visual | 14 identical · 37/37 | **byte-identical · 37/37** after every slice | every slice |

### What `pnpm verify:fast` does today (input for VERIFY-4) — `server/dev/verify-fast.ts`

1. Runs the preflight (reports what of his is running; refuses only if this run's own ports are taken), then the
   whole-tree `pnpm typecheck` and `pnpm lint`.
2. Runs `vitest related --run` on the `.ts`/`.tsx` files that differ from `HEAD` (tracked changes plus untracked,
   non-ignored files): the unit **and** integration tests that import them — so tree-wide guard tests that import nothing
   changed are skipped, and nothing runs when no TS changed.
3. `--e2e` adds the whole e2e suite, sharded (4); it writes no pass record, so it is never a substitute for `pnpm verify`.

### The devDependency and ARCHITECTURE.md lines, ready for after the cut-over (not written this session)

Only when `/api/health` on 8787 names `code_root = C:\Forex Trading\hamrah-live`, and you have said so:

- `knip` **6.43.0** (dev) — *replaced:* nothing; it is the dead-code check OPT-0 ran by `pnpm dlx`. A gate stage
  (`pnpm deadcode`) from OPT-1, config moved to the root `knip.json` with `ignoreExportsUsedInFile: true` and
  `e2e/*.setup.ts` as entries. *Rules out:* dead files, exports and dependencies returning unseen.
- `dependency-cruiser` **18.7.0** (dev, with the project's TypeScript) — *replaced:* nothing; the import rules of OPT-5,
  starting from today's violations as a recorded baseline that may only shrink (the file-length ratchet's shape, D-141).
  *Rules out:* new cycles, `server → client`, `repository → domain`, a feature reaching into another's internals once
  public surfaces are ruled.
- **Not proposed for the gate:** jscpd and source-map-explorer stay report-only, by `pnpm dlx` from `opt/README.md`.
