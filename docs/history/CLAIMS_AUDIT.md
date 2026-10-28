# Claims audit — day 15, 2026-09-17

`PHASE5_BEFORE_MT5_SPEC.md` §2. Each row names the file and symbol that makes a claim true, or says that
nothing does. There are three verdicts: **verified** (code or a test holds it), **unverified** (it may be
true, but nothing holds it), and **false** (the repo says otherwise). A document is never counted as
evidence for another document. `data/` was not read.

**Method, added 2026-09-17 (day 15b): check that the referenced section exists.** A citation to a
section that is not there is a verdict of its own, **false**, whatever the cited text would have
said. Instance 7 below is that case, and it survived a commit. Every "per §X" gets opened.

**A marker, not a fourth verdict — added 2026-09-17 (day 15b): _scheduled_.** A claim whose evidence
is scheduled is not the same as a claim whose evidence is missing. Both are **unverified** today, but
only the second is anybody's fault. So an unverified claim whose evidence is already coming is marked
with **what will answer it and when**, e.g. *unverified · scheduled: `SPEC.md` §9's timed day, after
the week*. Auditing such a claim before its evidence arrives would record as a gap what the schedule
is about to close.

- **`CLAUDE.md`'s UX rules carry this marker now**, and get their verdict after the week
  (`PHASE5_BEFORE_MT5_SPEC.md` §4–§5): "faster than Telegram", "nothing is lost", and the other seven.
  The two named here are the ones the timed day and the trading days answer most directly.
- **Order:** day 16 first. Then this audit's remaining work *other than* the UX rules: the addenda, the
  rest of `ARCHITECTURE.md` §7, the other phase specs, and the three e2e flows. That runs after
  day 16, not in parallel, because both write to the same documents.

**Day 15 fixed nothing in this file.** Each row is its own decision. The only exceptions were the §1
corrections the owner ordered that day (D-227). False items in the MetaTrader spec come first, with a
proposed correction, and **the owner rules on each one**. **The rulings, and where each was applied,
are in "Rulings" at the end** (day 15b).

**Where the audit stopped:** read in full: `PHASE2_MT5_FILL_SPEC.md` (all three parts),
`TRADING_MATH_AUDIT_AND_PLACEMENT.md`, and `SPEC.md`; `CLAUDE.md`'s enforcement claims (rules 1–13
and Commands). **Not audited:** `CLAUDE.md`'s UX rules and stack table; the three `ADDENDUM_*` files;
`ARCHITECTURE.md` §7 beyond the two standing rules, and the §3/§6 banners beyond the §6 date banner;
`PHASE2_PLAN_CARD_SPEC.md` beyond §16; `PHASE2_CARD_INTERACTION_SPEC.md`; `PHASE3_*`; `PHASE4_*`; and
`PHASE5_BEFORE_MT5_SPEC.md` beyond the rows cited here. `DECISIONS_after_11d.md` was read, but only
§2 and §3 have rows below.

> **This audit is not complete, and its row count should not be read as coverage.** As of day 15b the
> following are still **unaudited**:
> - the three `ADDENDUM_*` files;
> - most of `ARCHITECTURE.md` §7;
> - every phase spec except `PHASE2_MT5_FILL_SPEC.md`;
> - `CLAUDE.md`'s UX rules and stack table;
> - three of `SPEC.md` §6's four e2e flows.
>
> Spotted in passing on 15b, without a row-by-row pass, was the §3 rebuild banner's finding-#1
> sentence (see "Rulings").

---

## Finding #1 — a false technical belief, a different class from the rest

> **"SQLite cannot add a kind-conditional CHECK by `ALTER`."**

**False on SQLite 3.53.4.** `ALTER TABLE … ADD COLUMN` accepts a column CHECK that names other columns.
SQLite enforces it on insert and on update, and at `ADD` time it tests every existing row. Held by
`server/db/sqlite-add-column-check.integration.test.ts`, which was proven red. Recorded as D-227.

The documentation (lang_altertable.html) states the existing-row test. **It does not say either way
whether such a CHECK may reference another column**, so that half is observed behaviour, not documented
behaviour. That is why a test holds it rather than prose.

**Why this is a different class.** The four earlier instances, and 5–6 below, were *claims*: a statement
about the repo that nothing had checked. This was a *belief*: a statement about a tool that was never
tested. A belief does more damage because it gets used silently in later reasoning. Nobody cites it;
it is simply assumed.

**Where it was used.** It must not be confused with the *true* statement "SQLite cannot `ALTER` an
**existing** CHECK", which is correct wherever it appears (`server/db/migrate.ts`:22, `ARCHITECTURE.md`
§3 banner, `SPEC.md`:374, `migrate-rebuild.integration.test.ts`:19).

| where | text | effect |
|---|---|---|
| `ARCHITECTURE.md` D-091 | "Both carry kind-conditional CHECKs, which SQLite cannot add by `ALTER`" | put `plan_source` into 0002's rebuild. Annotated today |
| `PHASE2_PLAN_CARD_SPEC.md` §16 | "`plan_source` carries a kind-conditional `CHECK`, which SQLite cannot add by `ALTER`" | same. Annotated today |
| `0002_plan_and_instruments.sql`:8–11, :131–133 | "a kind-conditional CHECK cannot be added by ALTER, so deferring it would cost a second full rebuild" | **the rebuild itself**. Annotation pending (owner's open point 1) |
| `0003_price_needs_its_instrument.sql`:37–39 | "It lands now because a CHECK cannot be added by `ALTER`" | justified 0003 as a rebuild |
| `SPEC.md` §8, line 362–363 | "a CHECK cannot be `ALTER`ed in, so this rebuild was the only chance to add it" (the stop-side CHECK) | same |
| `DECISIONS_after_11d.md` §2, line 50 | "The table-level CHECK needs a full `cards` rebuild" | held `risk_amount_minor` behind a rebuild. PHASE5 §8 corrected today |
| `server/db/plan-room.integration.test.ts`:80–81 | "SQLite cannot add one of those with `ALTER TABLE`" | annotated today |
| `PROMPT_DAY11B.md`:118 | *(historical citation only: the briefs are out of scope)* | the brief that ordered the rebuild |

**The half-knowledge that was never carried back.** `0005_account_thresholds.sql`:15–16, 2026-09-15:
*"A column CHECK is allowed in ADD COLUMN and SQLite tests it against existing rows — verified on
3.53.4 before this file existed."* The capability was checked, but only for a single-column CHECK. The
question that mattered, whether the CHECK may name *another* column, was never asked, and no earlier
document was revisited.

**What it cost:** 0002 and 0003 were full `cards` rebuilds, the cascade-trap path. 0003's could have
been an `ADD COLUMN`-shaped change. 0002 still needed its rebuild to widen `kind` (an existing CHECK),
so the belief decided what 0002 carried, not whether it ran.

## Instances 5 and 6 — claims nothing verified (the earlier class)

| # | document | claim | what was true |
|---|---|---|---|
| 5 | `PHASE2_MT5_FILL_SPEC.md` Amendment 1 §11 (2026-09-13) | `ALTER TABLE cards ADD COLUMN plan_source TEXT; CHECK (…)` | the column had existed since 0002 (the day before). Run as written, it fails with `duplicate column name` and the bare `CHECK` is a syntax error, so the migration rolls back and the server does not start. **Corrected today** |
| 6 | `PROMPT_DAY15.md`, "On premises" (2026-09-16) | Amendment 1 "contains the `plan_source` DDL as quoted in §1" | §1 quotes a single column-level statement; Amendment 1 has two statements |
| 7 | commit `c00d5b7` message (2026-09-17) and `PHASE5_BEFORE_MT5_SPEC.md` §4 | "MT5 Amendment 2 (… **plan-first correction**)"; "Run it plan-first, per … Amendment 2 **§13.1.1**" | **no §13.1.1 existed**, in the commit or on disk. Amendment 2 §13.1 records the **order-first** flow ("The plan is written AFTER the order is placed") and builds §14 on it. The shape matches instance 1 (text described but never on disk). **Ruled 15b: it counts. It is the owner's error, instance 1 repeated exactly, and the week follows plan-first.** §13.1.1 inserted verbatim on 15b. `git log -S "13.1.1"` found it only in `9828235`, which cites it, so the file and the history agreed |

---

## A. `PHASE2_MT5_FILL_SPEC.md` — priority 1

### A.1 False: each needs the owner's ruling

| § | quotation | verdict | evidence | proposed correction |
|---|---|---|---|---|
| §11 | the `plan_source` DDL | **false** | 0002:134, 0003:62, 0003:107–108 | **done today** (D-227) |
| §4 | "This is `CLAUDE.md`'s advisory-only rule" | **false** | `CLAUDE.md` has no advisory-only rule (no "advisory" anywhere in it). The nearest statement is `SPEC.md`:61–64 (14b, D-207): "when it comes it is read-only" | cite `SPEC.md` §2's 14b note (D-207) instead. The same false citation is in `PHASE2_PLAN_CARD_SPEC.md`:154 and `PHASE5_BEFORE_MT5_SPEC.md` §0 |
| §6 | "replaces the **three** hand-seeded rows of that spec's instruments table" | **false** | one row is seeded: `0002_plan_and_instruments.sql`:79–82 (XAUUSD). No later migration inserts into `instruments`. 0002's own comment says "§4 lists three; Part 2 supersedes it" | "replaces the one seeded row (XAUUSD, migration 0002), whose `value_source` is `SEEDED`" |

### A.2 Assumptions the spec relies on without stating them, found today

These aren't quotations, so they get no verdict. They change the work the phase contains.

| what the spec relies on | what is true | consequence |
|---|---|---|
| §3 "Don't write the connector — port it", and §14 puts the plan fill first | HAMRAH's connector calls **neither `orders_get` nor `positions_get`** (`mt5_client.py` calls `account_info`, `symbol_info`, `history_deals_get` and `history_orders_get` only), and its test fake (`tests/conftest.py` `_fake_mt5`) mocks neither | §14's first item has **nothing to port**. Its read path, its normalisation and its mocks are new code |
| §6 "Instrument metadata comes from `symbol_info` — `trade_tick_value`, `point`, `volume_step`, `volume_min`" | the connector reads **none** of those fields. `value_per_unit_minor` is per **1.00 price unit** (`shared/risk.ts`:21–26), and turning a tick value into that needs the tick *size*; `point` is not the tick size on every symbol (MT5 documentation, not verifiable in this repo) | the list probably needs `trade_tick_size` and a stated conversion. **Owner to rule** once checked against MT5's documentation |
| §7 the ticket index `ON cards(account_id, mt5_ticket) WHERE mt5_ticket IS NOT NULL` | written before 14e. A deleted card now **stays in the table** (0007, D-218) and keeps its column values | re-filling a deal whose card was deleted would be refused by the index, with the refusal pointing at a hidden card. The predicate has to decide about `deleted_at` |
| §13.5 "Open plan is derived … a plan with no trade recorded from it" | since 14e: `listOpenPlans` joins only **live** trades (`server/repository/cards.ts`:225, `visible('live', 'recorded')`) | a plan whose trade was deleted is open again. That is consistent with §13.5, but worth one sentence |

### A.3 Every other claim

| § | quotation (short) | verdict | file · symbol |
|---|---|---|---|
| header | "Trigger: days 10–11 closed, plus one week of real journal use" | **unverified** (stale) | superseded by `PHASE5_BEFORE_MT5_SPEC.md`'s exit criteria; the header was never updated |
| §2 | "Profit and loss are the only numbers in the app that move the balance" | verified | `server/repository/cards.ts`:144 `BALANCE_KIND_IDS` from `affectsBalance`; `shared/card-kinds/result.ts`:26; `cards.integration.test.ts`:229 (plus `initial_balance_minor`) |
| §3 | the connector folder holds `mt5_client.py`, `normalize.py`, `broker_time.py`, `credentials.py`, `server.py`, `window.py` "with a pytest suite" | verified (exists) | `C:\Forex Trading\hamrah\connector\src\hamrah_connector\`; `tests\test_*.py`. **Not run today** |
| §3 | "a working MT5 connector … built and reviewed across HAMRAH's M1" | unverified | the HAMRAH repo has 6 commits under `connector/`; not inspected, not run |
| §4 | "TEDP's first non-negotiable" | unverified | TEDP is not in this repo |
| §4 | "The existing guard-test pattern already covers money floats and kind literals" | verified | `shared/no-float-money.test.ts`; `shared/card-kinds/no-kind-literals.test.ts` |
| §5 | "a standing ⚠ banner above `ARCHITECTURE.md` §6 … got wrong three times" | verified | `ARCHITECTURE.md`:269–286 (D-024, D-026, D-045) |
| §5 | "HAMRAH's M2-T0 commit (`broker-clock deal stamps converted to true UTC, raw kept verbatim`)" | verified | HAMRAH `103b1ec` |
| §6 | "The codebase does not have floats in it" | unverified | the guard checks four shapes and lists its own gaps (`no-float-money.test.ts`:367–394, e.g. a float through a variable) |
| §6 | "the `_minor` guard test does not currently look at Python" | verified | `shared/source-files.ts`:21 `SCANNED_DIRECTORIES = ['client','server','shared']` |
| §6 | conversion "unit-tested at rounding boundaries the same way `parseMoneyToMinor` is" | verified (for the model) | `shared/money.test.ts`:33 (`1.005`) |
| §6 | "Prices convert to the instrument-scaled integers of `PHASE2_PLAN_CARD_SPEC.md` §3" | verified | `*_price_scaled` columns (0003); `shared/price.ts` `parsePriceToScaled` |
| §6 | "the owner's own TEDP rule: … `SYMBOL_TRADE_TICK_VALUE`" | unverified | external |
| §8 | "third field of exactly this shape after `hasImages` and `affectsBalance`" | verified | `shared/card-kinds/types.ts`:43, :45 (two boolean fields). `linkedFrom` and `settles` have been added since; they are not booleans |
| §8 | "No `switch (kind)` anywhere, per rule 7" | verified | `eslint.config.js`:24–31 `kindBranchSelectors`; `no-kind-literals.test.ts` |
| §9 | "`SPEC.md` §1's 'one user, one machine, no network'" | verified | `SPEC.md`:10–11 |
| §9 | "The connector's own tests mock the MT5 surface, as HAMRAH's already do" | verified, **for history calls only** | `tests/conftest.py` `_fake_mt5`: `account_info`, `symbol_info`, `history_deals_get`, `history_orders_get` |
| §11 | `orders_get()` returns `price_open`, `sl`, `tp`, `volume_initial` and its type | unverified | MT5 API, external. The connector reads those names from `history_orders_get` rows only (`normalize.py`:162–165) |
| Am. 2 | "He has now journalled real trades for several days" | unverified | would need `data/`, which is off-limits by rule |
| §13.2 | "Step 6 already exists: `from_plan_card_id`, write-once, and the 'record trade' path" | verified | `server/http/plan-link.integration.test.ts`:136; `server/repository/plan-link.integration.test.ts`:130; `client/features/cards/record.ts`. Exception: a permanent delete of the plan sets it NULL (D-225) |
| §13.2 | "the plan-versus-trade symmetry of `POSITION_COLUMNS`" | verified | `shared/card-kinds/position.ts`:77 `POSITION_COLUMN_NAMES`; `plan.test.ts`:72 |
| §13.3 | the tally "is scheduled outside this phase (day 14f §6)" | verified (now built) | `shared/day-tally.ts`:26 `dayTally`; `e2e/day-tally.spec.ts`; D-221 |
| §13.5 | "The schema has none of them" (placed / open / closed) | verified | no state column in 0001–0007 |

---

## B. `TRADING_MATH_AUDIT_AND_PLACEMENT.md` — priority 2

Every numeric table was **recomputed**, not read. The throwaway script is in the session scratchpad
and not committed.

### B.1 False

| § | quotation | verdict | evidence | proposed correction |
|---|---|---|---|---|
| §1.1 | "The general form, **which is what the code uses**: `lots = Risk ÷ (StopDistanceInTicks × TickValue)`" | **false** | `shared/risk.ts`:167 `sizeForRisk` works per **price unit** (`value_per_unit_minor`, `price_scale`); ticks and tick value appear nowhere | "the code uses the price-unit form: `floor(budget × price_scale × 100 ÷ (distance_scaled × value_per_unit_minor) ÷ lot_step) × lot_step`" |
| §1.1 | "`TickValue` must come from the broker … and the `instruments` table exists for it" | **false** | the column is value per price unit, and today's only row is `SEEDED` (0002:79–82) | "exists to receive it, converted to a price-unit value; see A.2" |
| §3.4 | the expected-longest-losing-streak table, e.g. "40% · over 100 · ~7.2" | **false** | the table is the leading-order approximation `log_{1/q}(n·p)`. The exact expectation, by DP, is higher in every cell: 35%: 7.5 / 9.1 / 10.7 · 40%: 6.5 / 7.9 / 9.2 · 50%: 5.0 / 6.0 / 7.0 | replace with the exact figures. §3.4's sentence ("seven losses inside a hundred is expected") still holds, more strongly |
| §4.2 | "Net R … against the linked plan's initial risk. **It is why the plan→trade link built in 11c matters** — without the link, there is no initial risk to divide by" | **false** as the schema stands | a `#result` links to nothing: 0003:110 confines `from_plan_card_id` to TRADE; `types.ts`:62–67 `settles` is "a declaration, not a link" | "Net R needs a result→trade link, which does not exist. It is the remaining customer of the `cards` rebuild (Phase 5 §8)" |
| Part 2, row 5 | "Break-even win rate · ❌" | **false** (stale) | `shared/break-even.ts`:19 `breakEvenBp` (D-203, day 14) | ✅ `shared/break-even.ts` |
| Part 2 | "Three of nine are built" | **false** (stale) | four, with row 5 | "Four of nine" |
| Part 5 | "total open risk (4.2 of Part 3)" | **false** (cross-reference) | it is §3.2, placed in §4.1 | "(§3.2, placed in §4.1)" |

### B.2 Every other claim

| § | quotation (short) | verdict | file · symbol / computation |
|---|---|---|---|
| header | "Status of the app: phase 4 in progress" | unverified (stale) | phase 4 closed 2026-09-16 (`SPEC.md` §8) |
| §1.1 | "Stop 10.00 → $1,000 per lot. Risk $200 → 0.20 lot" | verified | `sizeForRisk` formula with 0002's `value_per_unit_minor` 10000 → 20 hundredths |
| §1.1 | "round down to `volume_step` — never up"; "`volume_min` floor … a refusal" | verified | `risk.ts`:185–188 (`Math.floor`, `BELOW_MIN_LOT`) |
| §1.1 | "That is already the rule in the owner's own TEDP specs" | unverified | external |
| §1.2 | "risk is computed against `balance_at_plan_minor`" | verified | `client/features/cards/risk/PositionSummary.tsx`:107–109; `client/features/open-plans/openRisk.ts`:9 |
| §1.3 | `E = 0.4 × 2 − 0.6 × 1 = +0.20R` | verified | computed |
| §1.4 | the 18-figure drawdown/recovery table | verified | computed; every cell matches to two decimals |
| §1.5 | `p = (1 + c)/(1 + R)` and its table | verified | derived from `p(R−c) − (1−p)(1+c) = 0`; computed. R=3 is 26.25, printed as 26.2 |
| §1.6 | "the app currently stores `profit_minor` and `loss_minor` only" | verified | no cost column in 0001–0007 |
| §1.6 | "Initial Risk … The app has this once a `#trade` carries both" | verified | `risk.ts`:142 `riskForVolumeMinor` |
| Part 2, row 1 | "`risk_pct_bp` × `balance_at_plan_minor`" | verified | `risk.ts`:112 `riskBudgetMinor` |
| §3.1 | "The app already sums `#result` cards per day" | verified | `server/domain/balance.ts`:84 `dayLoss` (D-205) |
| §3.2 | "The open-plans strip already knows every open plan and its risk" | verified | `client/features/open-plans/openRisk.ts`:42 `openRiskOf` (D-204) |
| §3.7 | "With 27 trades, a measured win rate of 40% has a 95% interval of roughly 22% to 61%" | verified | exact Clopper–Pearson for 11/27 (40.7%) is 22.4–61.2%. Wilson at exactly 40% gives 23.9–58.6%. "Roughly" covers both |
| §3.7 | "With **27 trades**" (his history) | unverified | the Alpari export is not in the repo; `risk.ts`:5 repeats it |
| §3.8 | Kelly: 10% and 13.3% | verified | computed |

---

## C. `SPEC.md` and `CLAUDE.md` — priority 3

### C.1 False

| doc · § | quotation | verdict | evidence |
|---|---|---|---|
| SPEC §3 | the DDL block, presented as "## 3. Data model" | **false** as a description of the current schema | it is 0001's table: four kinds, no position columns, no `instruments`, no thresholds, no `deleted_at`. The live schema is 0001–0007 |
| SPEC §8:362–363 | "a CHECK cannot be `ALTER`ed in, so this rebuild was the only chance" | **false** | finding #1 |
| SPEC §8:526 | "**next** · Day-10 B1 … and B3 … first item … six sessions old" | **false** (stale) | **both closed on 12a**: commit `7e9310c`, D-147, D-148, `DAY10_PUNCH_LIST.md`:96, `e2e/day-tabs.spec.ts`, `e2e/strip-focus.spec.ts`. `SPEC.md`:557 says so in the same file. See D |
| SPEC §9 | "adding a fifth card kind … touching one folder plus one migration" | **false** as measured | corrected in the same section (`SPEC.md`:663–668): one folder, a line in each registry index, one token |
| CLAUDE rule 7 | "Adding a fifth card kind must touch one folder" | **false** as measured | the same measurement; `CLAUDE.md` was never updated |

### C.2 Every other claim

| doc · § | quotation (short) | verdict | file · symbol |
|---|---|---|---|
| SPEC §2 | Phase 2 "Trigger: days 10–11 closed, plus one week" | unverified (stale) | fired on 2026-09-12 (`SPEC.md`:318) |
| SPEC §3 | "`PRAGMA foreign_keys = ON` on every connection" | verified | `server/db/connection.ts`:21; the only `new Database(` in `server/` is `connection.ts`:19. No guard stops a second one |
| SPEC §3 | "Numbered, **append-only** migrations recorded in `schema_migrations`" | recorded: verified · append-only: **unverified** | `migrate.ts`:51–93 keys by filename with no checksum, so nothing detects an edited migration |
| SPEC §3 | "Do not create `months` or `days` tables" | verified | `migrate.integration.test.ts` exact table list |
| SPEC §3 | "The hashtag is not a column" | verified | `types.ts`:37 `hashtag`; no column |
| SPEC §4 | balance in `server/domain/balance.ts`, pure, "never a stored column" | verified | `balance.ts`; `balance.test.ts`:109. `balance_at_plan_minor` is a snapshot input (0002:119–127), not a balance column |
| SPEC §4 | ordering "`occurred_at`, then `sort_index`, then `id`" | verified | `server/domain/ordering.ts`:36 `compareCards`, `ordering.test.ts`:33, :58; `server/repository/card-columns.ts`:60 `ORDER` |
| SPEC §5 | delete account → rows and files; delete card → kept; delete image → siblings re-index; change day → re-index at the end; edit Result → delta | verified | `acceptance.integration.test.ts`:56, :121, :215, :244; `card-images.integration.test.ts`:103; `app.integration.test.ts`:235, :524 |
| SPEC §5 | "Any orphan row or file — is a bug — covered by an integration test" | unverified as universal | covered for the named deletes; nothing enumerates the paths |
| SPEC §6 unit | money at `.005`, balance fixture, `localDay()` at 01:00 Tehran, tied ordering | verified | `money.test.ts`:33; `balance.test.ts`:109; `shared/time.test.ts`:34; `ordering.test.ts`:33 |
| SPEC §6 int. 1–5 | the five integration tests | verified | `acceptance.integration.test.ts`:56, :215, :244, :329, :541 |
| SPEC §6 int. 4 | "**Every** CHECK constraint demonstrably rejects the row it targets" | unverified as "every" | the `cards` CHECKs of 0001–0003 and `account_type` are in `acceptance` §4; 0005 in `accounts.integration.test.ts`:155; 0006 in `migrate-daily-limit`:81; 0007 in `soft-delete`:253; `instruments` in `plan-room`:185. Nothing checks the schema's CHECK list against the tests |
| SPEC §6 E2E | four flows | paste: verified (`e2e/paste.spec.ts`:47) · the other three: **not checked** (time) | — |
| SPEC §6 guards | float arithmetic on `_minor`; `switch (kind)` | verified | `no-float-money.test.ts`; `eslint.config.js`:24–31, `no-kind-literals.test.ts` |
| SPEC §8:639–644 | the recurring date defect class | verified | duplicates `ARCHITECTURE.md`:269–286 |
| CLAUDE rule 1 | "A guard test scans the source and fails on a hit" | verified | `no-float-money.test.ts`, with its limits stated at :367–394 |
| CLAUDE rule 2 | "The account balance is never stored" | verified | no balance column; the snapshot exception is argued at 0002:119–127 |
| CLAUDE rule 3 | "Use `localDay()`"; the UTC-slice trap | verified | `shared/time.ts`:21; `time.test.ts`:34; `eslint.config.js` `utcDateSliceSelector` |
| CLAUDE rule 4 | foreign keys "set in the one factory everything must use" | verified (the factory) · "must use": unverified | `connection.ts`:18; enforced by nothing |
| CLAUDE rule 5 | card delete keeps images; account delete removes files; "No orphan rows, no orphan files, ever" | verified for the two named · "ever": unverified | `acceptance.integration.test.ts`:56, :215 |
| CLAUDE rule 6 | "Every destructive action is confirmed and states the true child counts" | unverified as universal | permanent delete: D-225; `e2e/images.spec.ts`:29. Not checked for the others |
| CLAUDE rule 8 | "Layers only call downward … The domain layer is pure" | unverified | holds today (`server/domain` imports no `db`, `repository` or `node:fs`), but no lint rule or test enforces it |
| CLAUDE rule 10 | strict TS, no `any`, no `@ts-ignore` | verified | `tsconfig.base.json`:8; `eslint.config.js`:52 `recommendedTypeChecked` (includes `no-explicit-any`, `ban-ts-comment`) |
| CLAUDE rule 11 | "No file over ~250 lines" · "no function over ~50" | files: verified · functions: unverified | `shared/file-length.test.ts` (D-141 ratchet) · nothing checks function length |
| CLAUDE rule 13 | `pnpm verify` is typecheck, lint, unit, integration, e2e | verified | `package.json`:21 |
| CLAUDE Commands | `pnpm db:reset` "refuses `data/` unless its path is typed (D-202)" | verified | `server/db/reset.ts`:13–18; `reset.integration.test.ts` |

---

## D. Recorded as pending: what no review touched

Ages count the build sessions since the item was written:
10 · 11a · 11b · 11c · 11c′ · 11c″ · 11d · 11e · 12a · 12b · 12b-2 · 12b-3 · 13a · 13b · 13b-2 · 13c ·
14 · 14b · 14c · 14d · 14e · 14f · 14g · 15.

**The headline is the reverse of the brief's premise.** Day-10 B1 and B3 are not work nobody looked at.
They were **done on 12a**, fourteen sessions ago. What went stale is the *record*: the `SPEC.md` row, a
line in `DECISIONS_after_11d.md`, and now `PHASE5_BEFORE_MT5_SPEC.md` §3, which budgets ~2.5 h for them
and cites the stale row as its source. The punch list itself (`DAY10_PUNCH_LIST.md`:96) is correct.

| document · place | item | written | stale since | age | status |
|---|---|---|---|---|---|
| `SPEC.md`:526 | "next: Day-10 B1 and B3" | 11e | 12a | 14 sessions | **done** (D-147, D-148). The row was never struck |
| `PHASE5_BEFORE_MT5_SPEC.md` §3 | "Day-10 B1 and B3 — ~2.5 hours, gate: after the week" | 15 (written 2026-09-17) | the day it was written | 0 | **schedules finished work.** Owner to rule: strike §3, or name what is actually left, if anything |
| `DECISIONS_after_11d.md` §3a | "Day 10's B1 and B3 were never built … They belong in 11e" | 11d | 12a | 14 | done |
| `DECISIONS_after_11d.md` §3c | "Four files are past the ~250-line rule … preferably a guard test" | 11d | 11e | 15 | done (`shared/file-length.test.ts`, D-141) |
| `DECISIONS_after_11d.md` §3b | `design:ux-copy` and `design:accessibility-review` not installed | 11d | — | 16 | **still open.** 11e reported them as still not loading (`SPEC.md`:541), and no later record says otherwise. Not checked today |
| `SPEC.md` §9, first criterion | the timed full trading day, "faster than Telegram" | day 1; handed off at the end of day 10 (`SPEC.md`:299) | — | 23 | **never run.** Now PHASE5 §4 |
| `SPEC.md`:488 | "unscheduled: a `CHECK` tying `risk_input_mode` to `risk_pct_bp` (D-134)" | 11d | — | 16 | open. Today's test shows `ADD COLUMN` can carry it once violations are counted (PHASE5 §8) |
| `SPEC.md`:488 | "storing typed risk money, if snapping proves wrong in use (D-127)" | 11d | — | 16 | open, waiting on evidence |
| `SPEC.md`:488 | "the order two back-to-back pastes are stored in" | 11d | 11e | — | done (D-137). Old row, harmless |
| `SPEC.md`:527 | "marks on saved cards and the open-plans strip (B-e)"; "margin: `accounts.leverage` … (B6)" | 11e | — | 15 | open. Margin was first recorded on 11d (`SPEC.md`:509–511) and appears in no later review or in PHASE5 |
| `SPEC.md`:574 | "the not-found screen and the browser tab title (`App.tsx`, `main.tsx`) — the 12b-3 remainder (D-167)" | 12b-3 | — | 11 | **open:** `client/app/locale/literal-rule.ts` `LITERAL_ALLOWLIST = ['client/app/App.tsx']`. Not in PHASE5 |
| `SPEC.md`:575 | "a spec walking every screen in Farsi — after 13a (D-167)" | 12b-3 | — | 11 | not checked today; not in PHASE5 |
| `SPEC.md`:604–605, :610 | motion and skeletons: "remaining, approved, **no trigger**" | 13c | — | 7 | disagrees with PHASE5 §6 ("Gate: the week"). One of the two is out of date |
| `SPEC.md` §8 session log | ends at **14b** | — | 14c | 5 | 14c–14g are not recorded in the day plan (a stale record, not stale work) |
| `TRADING_MATH_AUDIT_AND_PLACEMENT.md` §4.1, Part 5 | the streak-cost read-out on the risk field ("needs nothing new") | 2026-09-16 (before 14) | — | 7 | **not built and not scheduled.** Day 14 took the other three "nothing new" items (D-203–D-205), and neither `SPEC.md` nor PHASE5 mentions this one. Its table is also false (B.1) |
| `PHASE2_MT5_FILL_SPEC.md` header | "Status: APPROVED, DEFERRED. Trigger: …" | 2026-09-12 | 15 (PHASE5) | — | superseded by PHASE5's exit criteria; the header was never updated |
| `ARCHITECTURE.md` D-091 | "it becomes an application-layer check the day one can" | 11b | 11c′ | — | done (`link.ts`, 11c′). Recorded in `SPEC.md`:423 |

---

## E. Spot check

Five "verified" rows were re-run against the tree before this file was committed:
`sizeForRisk` at `shared/risk.ts`:167 · `SCANNED_DIRECTORIES` at `shared/source-files.ts`:21 ·
`listOpenPlans` at `server/repository/cards.ts`:212 · `breakEvenBp` at `shared/break-even.ts`:19 ·
`LITERAL_ALLOWLIST` in `client/app/locale/literal-rule.ts`.

---

## Rulings — 2026-09-17, day 15b (`PROMPT_DAY15B.md`)

### Applied

| finding | ruling | applied in |
|---|---|---|
| instance 7, §13.1.1 missing | counts; owner's error; the week is plan-first | `PHASE2_MT5_FILL_SPEC.md` §13.1.1 (verbatim); `PHASE5` §4's citation now resolves |
| A.1 §4, "`CLAUDE.md`'s advisory-only rule" | accepted, and the rule given one home (below) | `SPEC.md` §2 "The advisory-only rule"; MT5 §4, `PHASE2_PLAN_CARD_SPEC.md` §6, `PHASE5` §0 point there (D-228) |
| A.1 §6, "three hand-seeded rows" | accepted | MT5 §6: "the one seeded row (XAUUSD, migration 0002)" |
| A.2 plan fill is not a port | recorded where assumed | MT5 §3 note and §14 item 1: new code, estimated as a port |
| A.2 `symbol_info` fields | recorded, **unverified against a live terminal** | MT5 §6.1: `digits`, `trade_tick_value`, `trade_tick_size`, `volume_step`, `volume_min`, `trade_contract_size` cross-check |
| A.2 ticket index versus soft delete | uniqueness among non-deleted cards; a restore that would duplicate a live ticket is refused with its reason; lands with the fill | MT5 §7 and §7.1 (D-229) |
| B.1 §1.1 ticks (both rows) | accepted | trading-math §1.1, the price-unit form as in `sizeForRisk` |
| B.1 §3.4 streak table | accepted: exact values, method stated, the size and direction of the error said | trading-math §3.4 and its corrections block |
| B.1 §4.2 Net R via the 11c link | accepted, with its consequence: Net R is the `cards` rebuild's customer, gated on the cost columns | trading-math §4.2; `PHASE5` §8 (D-230) |
| B.1 Part 2 row 5, "three of nine", Part 5 cross-reference | accepted | trading-math Part 2, Part 5 |
| D `SPEC.md`:526 "next: B1 and B3" | row removed | `SPEC.md` §8; the removal is recorded in the 14c–15b log entry |
| D `PHASE5` §3 | deleted, heading kept so §4–§11 keep their numbers | `PHASE5` §3 |
| D `SPEC.md` session log ends at 14b | brought to 15b | `SPEC.md` §8 |
| D motion and skeletons, "no trigger" versus "gate: the week" | the gate is the week | `SPEC.md` §8 phase 4 table and paragraph |
| D margin · `App.tsx` remainder · streak read-out | each given a gate | `PHASE5` §11 |
| the `.sql` banner (owner's open point) | narrowed to "while `pnpm dev` is running" | `ARCHITECTURE.md` §3 banner (D-231) |
| "both ⚠ banners" in the briefs | there are five | `ARCHITECTURE.md`, an index at the top |
| *follow-up* §3 rebuild banner states finding #1 | **the owner overruled `scope-warden`: correct it.** Annotate history; correct instructions | `ARCHITECTURE.md` §3 banner, citing D-227 and `sqlite-add-column-check.integration.test.ts` (D-232) |
| *follow-up* 0002's header states finding #1 | **the owner withdrew his §8 order and upheld `scope-warden`: leave 0002 alone.** An append-only rule with one exception invites more. D-227 and the row below already do the annotation's job | nothing edited; ruling recorded (D-232) |
| *follow-up* MT5 §7.1's open question, which ticket each kind stores | namespaced values `ORDER:<n>` / `POSITION:<n>` in a `TEXT` column, not a composite index | MT5 §7 DDL and §7.2 (D-233) |
| *follow-up* the two cases D-233 left open | `DEAL:<n>` is a third namespace; uniqueness is per `(kind, ticket)`, because three kinds about one position are three records, not three counts | MT5 §7.2–§7.3, with the reason written beside the rule (D-235) |
| *follow-up* the read-only guard, cited for weeks as an existing safety net | it is built **first** in the MetaTrader phase, before any connector code | MT5 §4 and §14 item 0; `SPEC.md` §2 (D-234) |

### Two classes named, one the mirror of the other

- **A claim that nothing verifies.** This is the audit's main class, instances 1–7: a document says
  something is true, or exists, and nothing holds it.
- **A stale record that made finished work look pending.** This is the mirror image. Day-10 B1 and B3
  were done on 12a, but `SPEC.md`'s "next" row was never struck. On 2026-09-17 it became a 2.5-hour
  line in a phase spec (`PHASE5` §3). One direction makes work look done that is not; the other makes
  work look pending that is done. **Both go in this list.**

### A load-bearing rule with no stated home — a different finding from a wrong citation

A wrong citation is a pointer to the wrong place. This finding is worse: **there was no right place.**
The project's single most important constraint (the app never places an order; MetaTrader is read-only
forever; a warning never blocks a save) was cited from three documents to "`CLAUDE.md`'s advisory-only
rule". `CLAUDE.md` has no such rule. The nearest text was one sentence in `SPEC.md`'s 14b note ("when it
comes it is read-only"). A constraint someone looks for and cannot find is the kind that gets softened.

**Home chosen: `SPEC.md` §2, a named block "The advisory-only rule"** (D-228). §2 is the fence
`scope-warden` enforces, and `SPEC.md` is the document `CLAUDE.md` makes the tie-breaker. Every other
mention now points there instead of restating it.

**And one premise of the ruling was itself false:** the brief said "the read-only guard test enforces
it". **No such test exists.** There is no MetaTrader code in this repo; `order_send`, `orders_get` and
`positions_get` appear only in documents. MT5 §4 *specifies* the guard for when a connector exists.
Today the behaviour is safe only because nothing here can reach MetaTrader at all. `SPEC.md` §2 and
MT5 §4 now say so.

### Found on day 15b, from the brief's own premises

| premise | what was true |
|---|---|
| "the read-only guard test enforces it" | no such test; see above |
| the old streak figures "came from `ln(N) / −ln(1−p)`" | **the owner misattributed a formula he wrote himself.** This is the audit's class applied to his own work, and he asked for it recorded as such. The figures are `log_{1/q}(n·p)`, as B.1 says. `ln(N)/−ln(q)` gives 9.02 at 40%/100, not 7.2. The exact values were recomputed on 15b and match B.1 at its one decimal. The error is 0.4–0.9 at the table's precision (0.34–0.89 unrounded) |
| "the logon server does not run under `--watch`" | true (`scripts/journal-server.cmd`). But it **listens on 8787, the same port as `pnpm dev`'s API** (D-195), so the banner's `netstat` check could not tell the two apart. The narrowed banner checks command lines instead. And the logon server runs from source, so a *new* `.sql` file is applied at its next start. The banner keeps that |
| "the connector reads none of the `symbol_info` fields" (A.2) | it reads one of them, `digits`, for price formatting (`mt5_client.py` `_symbol_digits`); it reads none of the fields §6 listed |

### Still open after 15b — found, not fixed

| where | what | why not today |
|---|---|---|
| `0002_plan_and_instruments.sql`:8–11, :131–133 | finding #1 in the migration's header. **The correction is D-227 and `server/db/sqlite-add-column-check.integration.test.ts`**; read those, not the header | **ruled: stays unedited, permanently** (D-232). It is an applied migration and a historical record. This row is its annotation |
| `0003_price_needs_its_instrument.sql`:37–39 | finding #1 | **the same ruling** (D-232): unedited; this row is its annotation |
| `SPEC.md` §8, the 11b amendment ("a CHECK cannot be `ALTER`ed in") | finding #1 (C.1) | not in 15b's rulings |
| `PHASE2_MT5_FILL_SPEC.md` header | "Trigger: days 10–11 closed…" is stale (A.3) | not in 15b's rulings |
| `PHASE5` §8 | whether a fill-time pairing makes the `cards` rebuild unnecessary | to be answered before the gate opens |

---

## Day 16, 2026-09-17 (`PROMPT_DAY16.md`) — found while building the first MetaTrader session

### Instances 8 and 9 — both ruled false by the owner, both his

| # | where | claim | what was true | ruling |
|---|---|---|---|---|
| 8 | `PROMPT_DAY16.md` §1 and §3, written the day before | §1: today's connector does *"initialize / login / shutdown, terminal_info, account_info … Nothing else. No symbol reads, no orders, no positions"*. §3: *"Pending orders and open positions, read from the terminal, listed"*, with prices crossing as integers | §3 needs `orders_get` and `positions_get`, which §1 forbids, and an integer price needs `digits` from `symbol_info`, which §1 also forbids. **A brief that contradicts itself within two sections**, one day after it was written, and nobody noticed until the list was planned | **false; the owner's error.** The allow-list was ruled as eight calls (D-237) |
| 9 | `PHASE2_MT5_FILL_SPEC.md` §5 | *"The broker offset is **measured, never configured**. HAMRAH's M2-T0 commit … is the reference"* | M2-T0 hardcodes `BROKER_TZ_NAME = "Europe/Athens"` (`hamrah/connector/src/hamrah_connector/broker_time.py`:26) and derives the offset from the zone's rules: **configured, not measured** | **false; the owner's.** Corrected in §5, with the method left open for the `#trade` fill (§16) |

**Why instance 9 is worth more than an ordinary correction.** §5 is the section that warns about a known defect class,
the fourth instance of the date defect (`ARCHITECTURE.md` §6's banner). The example it cites as the model of the right
behaviour commits that very defect. A reader who follows the citation ports the defect **on the warning's own
authority**. That is a different shape from a stale or unverified claim: the pointer meant to protect against the
defect leads to it.

### The §1 premises, now verified

| premise in the brief | what is true (day 16) |
|---|---|
| "where the existing connector lives, what it does, and whether it ports" | `C:\Forex Trading\hamrah\connector\` as MT5 §3 said; 52/52 tests pass on Python 3.14.4. It ports partly. **Its demo gate and its stored credentials did not port, by ruling** (D-238, D-239) |
| "whether Python and the `MetaTrader5` package are installed" | Python 3.14.4 (default `python`) with `MetaTrader5` 5.0.6090 and pytest; Python 3.12.3 with `MetaTrader5` 5.0.6147, no pytest. Terminal build 6182, logged into an Alpari demo account |
| a guard "would fail" | it was run against five deliberate violations and a `.pth` file, each red for its stated reason (D-236) |

### Found in this session's own work — the audit's class, applied to the plan

- **The day-16 plan proposed Farsi for copy already approved.** It offered new text for the not-found screen and the
  tab title without reading `FARSI_COPY_REVIEW.md` §1, where `app.notFound.*` and `app.title` (R7) had been approved.
  Two of the proposed rows differed. Found before any code used them; the §1 text stands (`FARSI_COPY_REVIEW.md` §20).
- **A test that was never seen to fail was withdrawn.** The optionality "tripwire" in the terminal integration test
  stayed green when a read was injected, because Hono runs handlers in registration order. It was testing the
  framework, not the property. It was replaced by an import-graph test that was seen to fail (D-241).
- **The plan's placement of the terminal source did not survive the line ratchet.** `app.ts` sits exactly at its
  D-141 ceiling, and a file that shrinks fails too, until `file-length.test.ts` is edited, which the day's rule
  forbade. The plan had not checked. The route is mounted by `main.ts` instead (D-241), which turned out stronger.
- **A ratchet that could not reach its own end state.** `literal-rule.ts` said the allow-list would be "empty when
  that lands", and `literal-rule.test.ts` failed on an empty list (`lintFiles([])` lints the whole repository). A
  claim about the guard that the guard itself contradicted, from 12b to day 16. Fixed by the owner's ruling (D-243).
- **A failure reported as absence, found live.** A connector left without a console could not run `tasklist`
  and answered "terminal not running" while the terminal was open. It is now an error (D-239), found by looking,
  not by the suite — the shape of `ARCHITECTURE.md` §7's banner.
- **The "unexplained 502" is the API restarting — narrowed from the traces, then caught in the act** (day 16;
  the owner's instruction to read the traces before treating the rate as a claim. 13c added
  `trace: 'retain-on-failure'` for exactly this, and this is the first time it paid).

  | step | what it showed |
  |---|---|
  | the two surviving traces | Vite answered its own module requests normally (200, 1–3 ms) **at the same instants** that every `/api/…` request was refused in **3–11 ms**. A connection refused, not a slow answer. So **the API was not listening**, twice, 5.5 minutes apart in one run, and answering again by the next spec |
  | what no trace could show | that process's own output: `webServer.stdout` was `'ignore'`, so `node --watch`'s `Restarting …` line and the startup banner with its pid went nowhere. **Both are piped now** (`playwright.config.ts`), which costs nothing on a green run |
  | the first run with it piped | **4 × `Restarting 'server/main.ts'`, 5 startups.** The 502 is the API restarting — it is not a mystery about the proxy, the database or the port |
  | one confirmed trigger | that run's failing tests took **9.1 h and 1.6 h**: the machine slept, and every restart line lands immediately after a sleep. On resume the watcher fires and the server restarts under whatever spec is running |
  | tested and **false** | that an edit elsewhere in the repo restarts it. With `node --watch server/main.ts` running, appending to a root `.md`, writing in `data-e2e/` and writing in `test-results/` produced **no restart**. The watcher follows loaded modules, not the repository |

  **Still open:** whether the two daytime 502s (16:55 and 17:01, no sleep involved) were restarts from some other
  trigger. The piped output will name it next time; nothing else needs doing until then. **A candidate fix worth
  one line of thought when it is:** the e2e run starts the app with `pnpm dev`, so the API runs under
  `node --watch` — a watcher that has no purpose in a test run and is one source of exactly this.

  **A mistake to learn from:** the second failure's traces were lost, because `test-results/` is emptied at the
  start of the next run and the rerun came first. Copy the folder before rerunning — the memory said so.

---

## Day 18, 2026-09-18 (`PROMPT_DAY18.md`) — found inside the test suite

### Instance 10 — **false**, and it is this project's signature defect class, from the inside

`server/repository/accounts.ts:14-16`, as it stood until day 18:

> *"Rows are parsed back through `AccountSchema` on the way out. That is what catches a renamed or
> dropped column: the integration suite goes red immediately, the same feedback a type error would
> give."*

**False, and proven so by the thing it failed to catch.** `mt5_account_number` reached migration 0008
and `AccountSchema` and was left out of the repository's `COLUMNS`, its `INSERT` and its `UPDATE`.
Nothing went red. Parsing on the way out cannot notice a key that never arrives, because
`AccountSchema` **defaults** every nullable column added by a later migration — deliberately, so an
older backup still restores (D-086). So a forgotten column reads back as `null`, which is also its
empty value, and every round trip agrees.

**What it would have cost:** the whole of D-244. The binding would read `null` forever, so the fill
would ask to link the account on *every* fill and *set and not matching* — the state that refuses —
could never occur. A feature silently absent, with the suite green.

**The rule that replaces the claim:**

> **A round-trip test proves nothing about a column whose empty value is also its default.**
> Give it a value only the round trip could produce.

And its mirror, one level along, found in the same proof:

> **Asserting an update's return value proves the merge and says nothing about the `SET` clause.**
> `updateAccount` returns the row it validated, not the row the table holds.

**Why this is instance five of a known class, not a new one.** `ARCHITECTURE.md` §7's banner names four
bugs whose shared root is *the harness believed something about its own setup and nothing checked that
belief* — D-039, D-053, D-060, D-070 (the 71 junk accounts, answered by a stale server on 8787). Each
was found by a person looking at a browser or at the data. **This one is the same root found inside the
test suite itself:** the test read its answer from the code under test rather than from the store, so
the code and the test agreed with each other about a column neither of them touched. The comment above
was the belief; nothing checked it.

**Applied:** the comment is narrowed in place to what parsing actually guards, and says what it does
not. The original is preserved here, which is the point of this file.

### The class, audited rather than assumed — the owner's instruction, day 18

Every nullable column added by `ALTER TABLE`, asked whether a test gives it a value only the round trip
could produce and reads it back through the repository:

| column | migration | verdict |
|---|---|---|
| `risk_pct_max_bp` | 0005 | **verified** — `accounts.integration.test.ts`, "the thresholds … round-trip" |
| `rr_min_hundredths` | 0005 | **verified** — same test |
| `daily_loss_max_bp` | 0006 | **verified**, indirectly: create → backup → restore → `listAccounts`. Its **`SET` clause was not**, and got a test on day 18 |
| `deleted_at` | 0007 | **verified** — `soft-delete.integration.test.ts`, against a real instant |
| `mt5_account_number` | 0008 | **verified** on day 18, after this instance |
| `mt5_ticket` | 0008 | **was unverified through the repository** — every proof was raw SQL against the table. Given a round trip on day 18, because the fill depends on it |

Update paths asserting only the returned object, never re-reading (the mirror rule):

| path | verdict |
|---|---|
| `updateAccount`, the daily limit | **was false** — return value only, in `migrate-daily-limit`. Fixed day 18 |
| `updateAccount`, the binding | **was false** in its first cut, caught by red-proofing it. Fixed the same day |
| `updateAccount`, `broker`/`name`/`updated_at` | **unverified, recorded not fixed** — `changes only the given fields and stamps updated_at` asserts the return only. These are 0001 columns whose absence from the `SET` many other tests would catch; **gate: the next session that touches `updateAccount`** |
| `updateCard` | **verified** — both cases re-read through `getCard` / `listCardsByDay` |
| instruments | n/a — no update function exists |
