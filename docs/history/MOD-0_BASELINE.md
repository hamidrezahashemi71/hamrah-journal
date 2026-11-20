# MOD-0 — the module ratchet, the style baseline, raw core (2026-11-21, on `bed0a0fe`)

The day's record behind D-1054 … D-1056. Module (C12): **core**. The ratchets live in `server/dev/ratchets/`; the
numbers below are what they recorded and may only fall. `specs\HAMRAH_MODULES_SPEC_v0.1.md` §2, §5.

## 1. The import ratchet — `pnpm imports` (C11, C13; D-1054)

dependency-cruiser 18.7.0 over `client server shared`, tests / fixtures / test support out. Core is everything outside
the nine modules' folders (`module-folders.ts`) and outside `server/dev/` (tooling).

| rule | edges recorded | what an edge is |
|---|--:|---|
| `feature-past-index` | 736 | `client/features/X/…` → `client/features/Y/…` other than `Y/index.ts` (type-only imports count) |
| `server-imports-client` | 3 | `server/live/telegram-text.ts` → the client's alert sentences and words |
| `repository-imports-upward` | 2 | `repository/live-cards.ts` → `domain/ordering.ts`, `repository/scenario-groups.ts` → `domain/scenario-group.ts` |
| `no-circular` | 45 | each edge of each cycle |
| `core-imports-module` | 235 | a core file → a module's file (C13) |

OPT-0 (2026-11-12) counted 627 feature edges and "34 cycle paths": today's cruise finds 743 feature edges, of which 7
go through a feature's `index.ts` (the doors UX-11B2 opened), and 45 cycle edges. The cruise takes ≈ 2.5 s;
`pnpm imports` 3.1 s wall on this machine, idle. A run fails only on an edge not recorded; a recorded edge that is gone
is printed and is taken out of `imports.baseline.json` by hand.

## 2. C14 — style literals in core (D-1055)

`sp2l 09:30 xauusd fenefx alpari blsh tehran`, any case, in **code only** — identifiers, string / template / regex
literals and JSX text, read through the TypeScript AST; comments are never counted. `.ts`/`.tsx` in core; tests,
fixtures and test support out. The spec's §2 counts (93, 70, 36 …) do not reproduce: they were file counts of a raw
`git grep`, comments and modules included. Raw text holds 331 hits in core files; code holds 116.

| literal | style hits | legitimate hits |
|---|--:|--:|
| `sp2l` | 53 | 11 |
| `09:30` | 11 | 2 |
| `blsh` | 27 | 0 |
| `tehran` | 6 | 0 |
| `xauusd` | 0 | 6 |
| `fenefx`, `alpari` | 0 | 0 |
| **total** | **97** (43 rows) | **19** (9 rows) |

**Style** — his method written into core: it moves to the style pack or to its module when phase 3 cuts it.
**Legitimate** — it stays in core: test data in a file not named as a test, the restore of backups from before 0027 and
0029, one format example in a message. No row mixes the two. An import of `shared/sp2l/` counts as style: it is core
reaching the `signals` module, and it goes when that C13 edge goes.

**Not scanned** (scope-warden): migrations' SQL. Its style seeds are 0029's setup `SP2L@1.0` with its eight checklist
items and 0047's eight waiting-list tasks (one says «یک بخش از SP2L v2 را بازنویسی کن», one names Hougaard /
Steenbarger); the schema names his plays in 0043's and 0057's `entry_type` CHECK and in 0051's `stop_atr_sp2l` /
`stop_atr_blsh` columns — frozen, as every applied migration is.

| file | literal | hits | lines | class | why |
|---|---|--:|---|---|---|
| `client/features/day-context/RecheckRow.tsx` | `sp2l` | 1 | 2 | style | an import of `shared/sp2l/` (signals) — core reaching the module; goes with its C13 edge |
| `client/features/day-context/locale/en.ts` | `09:30` | 1 | 40 | style | «The 09:30 proposal» — his prep time in a core sentence |
| `client/features/day-context/locale/fa.ts` | `09:30` | 1 | 38 | style | the same, in Farsi |
| `client/features/day-context/proposal.ts` | `sp2l` | 1 | 1 | style | an import of `shared/sp2l/` (signals) |
| `client/features/local-clock/localClock.ts` | `tehran` | 3 | 50, 53 | style | his city as a named zone (`Asia/Tehran` → «Tehran»; any other reads «local») |
| `client/features/local-clock/locale/en.ts` | `tehran` | 2 | 6 | style | the zone's word |
| `client/features/local-clock/locale/fa.ts` | `tehran` | 1 | 7 | style | the zone's word |
| `client/features/plan-build/buildSeed.ts` | `sp2l` | 2 | 41 | style | the per-play stop buffer (SP2L, BLSH; columns `stop_atr_*_hundredths`, 0051) |
| `client/features/plan-build/buildSeed.ts` | `blsh` | 2 | 41 | style | the per-play stop buffer |
| `client/features/plan-build/locale/en.ts` | `sp2l` | 2 | 71 | style | the per-play stop buffer's labels |
| `client/features/plan-build/locale/en.ts` | `09:30` | 2 | 21 | style | the opening range «01:00–09:30» in a prep level's name |
| `client/features/plan-build/locale/en.ts` | `blsh` | 2 | 71 | style | the per-play stop buffer's labels |
| `client/features/plan-build/locale/fa.ts` | `sp2l` | 2 | 65 | style | the same, in Farsi |
| `client/features/plan-build/locale/fa.ts` | `09:30` | 2 | 20 | style | the same, in Farsi |
| `client/features/plan-build/locale/fa.ts` | `blsh` | 2 | 65 | style | the same, in Farsi |
| `client/features/plan-build/settings/PlanBuildRulesBlock.tsx` | `sp2l` | 10 | 26, 27, 41, 54, 55, 58 | style | Settings' block for the per-play stop buffer |
| `client/features/plan-build/settings/PlanBuildRulesBlock.tsx` | `blsh` | 10 | 26, 27, 42, 54, 55, 58 | style | Settings' block for the per-play stop buffer |
| `client/features/plan-build/usePlanBuildForm.ts` | `sp2l` | 2 | 98 | style | the entry types `SP2L_E1` / `SP2L_E2` choose the stop family |
| `client/features/settings/registry.ts` | `sp2l` | 2 | 122, 123 | style | Settings' search entries for the per-play stop buffer |
| `client/features/settings/registry.ts` | `blsh` | 2 | 122, 123 | style | Settings' search entries for the per-play stop buffer |
| `client/features/stats/stats-fixture.ts` | `sp2l` | 3 | 31, 71, 107 | legitimate | test data — imported only by the stats render tests and `completion.test.ts` |
| `client/features/stats/stats-fixture.ts` | `09:30` | 1 | 47 | legitimate | test data (a list of times) |
| `client/features/stats/stats-fixture.ts` | `xauusd` | 1 | 107 | legitimate | test data |
| `server/analytics/columns/breakouts.ts` | `sp2l` | 1 | 27 | style | the export dictionary explains a breakouts column by SP2L's signal-bar test |
| `server/analytics/columns/plans.ts` | `sp2l` | 1 | 18 | style | the export dictionary names `entry_type`'s values (`SP2L_E1 …`) |
| `server/analytics/columns/trades.ts` | `sp2l` | 1 | 49 | style | the same, for trades |
| `server/analytics/columns/trades.ts` | `09:30` | 1 | 95 | style | «his acceptance of the 09:30 proposal» in a column's description |
| `server/domain/day-export/watch-text.ts` | `09:30` | 3 | 25, 32 | style | his watch window «09:30–15:13» and the 09:30 proposal, in day.md |
| `server/http/day-context-recheck.ts` | `sp2l` | 2 | 5, 6 | style | imports of `shared/sp2l/` (signals) |
| `server/plan-conditions/pass.ts` | `sp2l` | 1 | 8 | style | an import of `shared/sp2l/` (a generic `M1_SECONDS` living there) |
| `server/repository/guard-settings.ts` | `sp2l` | 1 | 60 | style | the per-play stop buffer's columns |
| `server/repository/guard-settings.ts` | `blsh` | 1 | 60 | style | the per-play stop buffer's columns |
| `server/repository/plan-trigger.ts` | `09:30` | 1 | 36 | style | «پرپ خودکار 09:30» in a refusal |
| `shared/card-revisions/labels.ts` | `sp2l` | 6 | 143 | style | the entry-type labels «SP2L E1» / «SP2L E2» |
| `shared/definitions-before-0027.ts` | `xauusd` | 1 | 17 | legitimate | history — the definition every journal held before 0027, for restoring a backup from then |
| `shared/live-guard/test-facts.ts` | `xauusd` | 3 | 33, 42, 110 | legitimate | test support — imported only by tests |
| `shared/mistakes/suspects/early-exit.ts` | `sp2l` | 1 | 6 | style | an import of `shared/sp2l/` (a generic `ceilDiv` living there) |
| `shared/plan-build/derive.ts` | `sp2l` | 3 | 38 | style | the stop family derived from his plays |
| `shared/plan-build/derive.ts` | `blsh` | 1 | 39 | style | the stop family derived from his plays |
| `shared/plan-build/rules.ts` | `sp2l` | 1 | 19 | style | each play's invalidation and 1R rule |
| `shared/plan-build/rules.ts` | `blsh` | 1 | 17 | style | each play's invalidation and 1R rule |
| `shared/plan-conditions/evaluate.ts` | `sp2l` | 4 | 6, 7, 131 | style | a plan's trigger waits for an SP2L signal (`detectSp2l`) |
| `shared/schemas/entry-type.ts` | `sp2l` | 2 | 11 | style | the entry-type enum `SP2L_E1`, `SP2L_E2` (frozen in 0043's and 0057's CHECK) |
| `shared/schemas/plan-build-settings.ts` | `sp2l` | 5 | 13, 22, 30 | style | the per-play stop buffer's schema and defaults |
| `shared/schemas/plan-build-settings.ts` | `blsh` | 5 | 14, 23, 31 | style | the per-play stop buffer's schema and defaults |
| `shared/schemas/plan-sources.ts` | `sp2l` | 1 | 34 | style | `SETUP_FAMILIES = [SP2L, BLSH, TREND]` |
| `shared/schemas/plan-sources.ts` | `blsh` | 1 | 34 | style | `SETUP_FAMILIES = [SP2L, BLSH, TREND]` |
| `shared/schemas/primitives.ts` | `xauusd` | 1 | 95 | legitimate | a format example in a message («expected a symbol like XAUUSD»); no default, no rule |
| `shared/settings-before-0029.ts` | `sp2l` | 6 | 17, 28, 33, 34 | legitimate | history — the setups as 0029 seeded them, for restoring a backup from before 0029 |
| `shared/settings-before-0029.ts` | `09:30` | 1 | 20 | legitimate | history — the same seed's checklist item 3 |
| `shared/setups/edit.ts` | `sp2l` | 2 | 2, 39 | legitimate | history — D-515 holds `SP2L@1.0` as in use: every backup before 0029 may hold answers to its checklist |
| `shared/watch/view.ts` | `sp2l` | 1 | 4 | style | an import of `shared/sp2l/` (`DETECT_MINUTES`) |

## 3. Raw core — what had to be switched off, and how (C17; D-1056)

`e2e/raw-core.spec.ts` starts its own WORK journal and Vite (`e2e/raw-core-harness.ts`), then: «Start with an account»
→ an account through the form → a #note → a #plan → «آمار» says "No trade in this range…".

| what | how |
|---|---|
| MetaTrader — connector, recorder EA, `HamrahExecutor`, `HamrahPrep` | absent: the connector at `127.0.0.1:9`; `APPDATA`, `HAMRAH_EXEC_FOLDER`, `HAMRAH_PREP_FOLDER` inside the test root, so every MetaTrader folder is empty and his Common folder unreachable |
| `ai`, `telegram` | no key, no token — a new journal's secrets folder is empty |
| `mentor` | no lessons (none in a new journal; the suggested ones are a press); no tip window (`tipWindowFor` draws none under any `HAMRAH_DATA_ROOT`) |
| `sim` | `HAMRAH_SIM_ROOT` inside the test root, `HAMRAH_SIM_CLIENT=none` |
| `signals`, `prep`, `breakouts`, `chart-lines`, the executor's passes | armed by the loop, with nothing to read |
| the style pack's seeds | 0029's `SP2L@1.0` (checklist by cascade) and 0047's eight tasks deleted before the journal opens (his Q2) |
| every other `HAMRAH_*` switch of the shard | dropped from the journal's environment |
| **left on** | the live guard and the plan-lapse rule, as shipped (his Q3) — the guard ticks every 5 s and finds no MetaTrader |

**Found, for the sessions that convert these areas:** a raw account has no instrument, so a #plan takes words only —
the form hides side and prices and says «This account's symbol is not registered yet» (only a terminal defines an
instrument); the account form's type defaults to «Prop»; the plan form's entry-type chips offer «SP2L E1» / «SP2L E2»
(D-1055's `entry-type.ts` row); «Conversation» (`ai`) is offered with no key; the app's own default language is still
Farsi (the spec runs in English, O4).
