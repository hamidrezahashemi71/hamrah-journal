# Day 11b — migration 0002 and the risk fields on `#trade`

> Open `C:\Forex Trading\hamrah-journal`, start a fresh session, paste everything below the line.

---

You are continuing **HAMRAH-JOURNAL**. Session 11a is done: 24-hour time, the float guard
(`shared/no-float-money.test.ts`, covering `_minor` `_scaled` `_bp` `_hundredths`), `shared/price.ts`,
`shared/risk.ts`, and the §11 recompute table in `risk/recompute.ts`. 632 unit · 156 integration ·
18 e2e green, verified in a real browser.

**11b is the schema session, and it is the one that can lose data.** Read the warning below before
you read anything else. `scope-warden` budgeted ~10.0 h for it — the largest of the four.

## Read, in this order

1. `CLAUDE.md`, `ARCHITECTURE.md` (the whole decision log, the ⚠ banner above §6, §7, §8)
2. `PHASE2_PLAN_CARD_SPEC.md` — **all five parts.** Part 3 **§16 is the authoritative column list
   for migration 0002.** Part 1 §3–§6 still binds on scaled prices, the instruments table and the
   maths. Part 2 §10 is today's `#trade` fields, §11 the recompute table (already implemented).
3. `PHASE2_MT5_FILL_SPEC.md` **Amendment 1 §11** — it adds a `cards` column today's migration must
   carry. Not built today.
4. `SPEC.md` §2 and §8 (the four-way split is recorded there).

---

# ⚠ The migration can silently delete every image row. Read this twice.

I checked the three files myself. These are facts, not assumptions:

| Where | What it says |
|---|---|
| `server/db/connection.ts:21` | `db.pragma('foreign_keys = ON')` on **every** connection |
| `server/db/migrate.ts:45–48` | every migration runs inside `db.transaction(() => { db.exec(sql) … })` |
| `migrations/0001_init.sql:53` | `card_images.card_id … REFERENCES cards(id) ON DELETE CASCADE` |

Put together:

1. Migration 0002 must **rebuild `cards`** — the `CHECK (kind IN …)` has to gain `'PLAN'`, and
   `plan_source`'s CHECK is kind-conditional. SQLite cannot do either with `ALTER TABLE`.
2. The rebuild recipe ends in `DROP TABLE cards`.
3. With `foreign_keys = ON`, **`DROP TABLE` performs an implicit `DELETE FROM` first**, which fires
   `ON DELETE CASCADE` — so **every row in `card_images` is deleted**, while the files stay on disk.
4. `PRAGMA foreign_keys` **is a no-op inside a transaction.** SQLite ignores it when a `BEGIN` is
   pending. So migration 0002 *cannot turn the cascade off from inside its own `.sql` file* —
   it will look like it worked, and the pragma will have done nothing.

That is the whole trap: the obvious defence is silently inert, and the damage is invisible until he
opens an old day and the screenshots are gone.

## The fix, and it is in the runner, not the migration

`migrate.ts` must follow SQLite's documented rebuild procedure, with the pragma **outside** the
transaction:

```
PRAGMA foreign_keys = OFF          ← outside, before BEGIN
  BEGIN
    …the migration's SQL…
    PRAGMA foreign_key_check       ← inside, before COMMIT — abort if it returns any row
  COMMIT
PRAGMA foreign_keys = ON           ← outside, after
```

Two things to get right:

- **`foreign_key_check` is not optional.** Turning enforcement off means the migration can now
  create orphans freely. That check inside the transaction is the only thing that catches it while
  rollback is still possible. If it returns any row, throw — the transaction unwinds and nothing is
  applied.
- **Never `ALTER TABLE cards RENAME TO cards_old`.** Modern SQLite rewrites FK clauses in *other*
  tables when you rename, so `card_images` would end up pointing at `cards_old` — a second silent
  corruption, this one permanent. The order is: create `cards_new` → copy → `DROP TABLE cards` →
  `ALTER TABLE cards_new RENAME TO cards`.

## Prove it with a test, not with a scratch database

A spike in a scratch DB proves it once. A test proves it forever, and this is a path that will be
walked again every time a CHECK constraint changes.

```
seed: 1 account, 1 card, 2 card_images rows
run:  migrate() with 0002 present
assert: card_images count is still 2, and each row still joins to its card
```

Run it **before** writing 0002's real contents — a red test against a stub migration that just does
the rebuild is the cheapest possible proof that the runner fix works.

## Also dropped by `DROP TABLE cards`, and easy to forget

`idx_cards_account_day` — 0001 line 49. Dropping the table drops its indexes. Recreate it in 0002.

## Two existing tests will fail, and both are correct to fail

- `migrate.integration.test.ts:38` — asserts the table list is exactly
  `['accounts','card_images','cards','schema_migrations']`. `instruments` joins it.
- `migrate.integration.test.ts:48` — asserts the index list is exactly
  `['idx_cards_account_day','idx_images_card']`.

Update them to the new expected sets. Do **not** loosen them into `toContain` — their exactness is
what will catch a forgotten index recreation on the next rebuild.

---

## What migration 0002 contains

**Authoritative list: `PHASE2_PLAN_CARD_SPEC.md` Part 3 §16.** On top of it, three things that must
not be missed:

**1. `balance_at_plan_minor INTEGER`** — Part 3 §14. The derived balance at the instant the card was
saved. Risk percent and risk money derive from **this**, never from the live balance. Otherwise a
plan made at $10,000 with 1% risk reports 0.83% once the account reaches $12,000 — a number that was
never true and that nobody chose.

**2. `plan_source TEXT`** — MT5 Amendment 1 §11. `NULL | 'PENDING_ORDER' | 'OPEN_POSITION'`, with
`CHECK (plan_source IS NULL OR kind = 'PLAN')`. `NULL` means hand-written. **This is why the rebuild
is today and not in 11c**: a kind-conditional CHECK cannot be added by `ALTER` later, so deferring it
costs a second full rebuild — and that second rebuild is this same cascade trap, run again.

**3. The two CHECK constraints in 0001 that must widen:**

- line 38 — `CHECK (kind IN ('ANALYSIS','TRADE','RESULT','NOTE'))` gains `'PLAN'`
- line 47 — `CHECK (kind IN ('ANALYSIS','TRADE') OR timeframe IS NULL)` gains `'PLAN'`.
  The owner asked for this explicitly: a plan card carries a timeframe.

`#plan` itself — the registry entry, the form, the linkage — is **11c**. Today the schema makes room
for it; nothing renders it. `from_plan_card_id REFERENCES cards(id) ON DELETE SET NULL` belongs in
this migration (never `CASCADE` — deleting a plan must not take the executed trade with it).

Also today: the `instruments` table, seeded with XAUUSD, including `value_source TEXT NOT NULL
DEFAULT 'SEEDED'` and `updated_at` (Part 3 §15). New table, no rebuild.

## Then: the risk fields on `#trade`

Part 2 §10. `shared/risk.ts` and `risk/recompute.ts` already exist and are tested — today is wiring
them to a form, not writing maths.

Defaults per the owner's own back-fill session: volume from 1% risk, stop 1.00 from entry, target 2R,
entry in dollars, XAUUSD only, risk shown in **both** dollars and percent, R:R displayed live.
Volume always rounds **down**, and the number shown is the **realised** risk after rounding, never
the intended one.

### One ruling on §11, which you flagged correctly

You were right that the stop row and the target row contradict each other. The ruling:

**2R is a seed, not an invariant.** The target field tracks 2R only until the human types in it.
After that the target is his, and moving the stop changes the displayed **R:R**, not the target.

Reason: the card exists to record what he intended. An app that silently rewrites his hand-chosen 3R
target the moment he nudges the stop has destroyed the one thing the card is for. Implement as a
`targetTouched` boolean in form state — **not** a database column; it dies with the form. Keep
`TARGET_R_HUNDREDTHS`. Add a test for each direction: untouched target follows the stop, touched
target does not.

## Small, and worth the 20 minutes

`keyboard-and-drafts.spec.ts:118` is flaky ~1 run in 3 and is **not** yours — you proved that on a
clean tree. `NewCardBar` is `disabled={dayView.loading}`, a disabled button cannot take focus, and
`openADay` waits for *visible*, not *enabled*. Fix the helper to wait for enabled. A suite that fails
a third of the time stops being read, and this one is about to get busier.

Do not "fix" it by changing the product. If pressing `N` during load should do something better than
nothing, that is a separate question for a separate day.

## What today is NOT

- **No `#plan` card kind rendered.** Registry entry, form, picker, linkage button, open-plans list —
  all 11c.
- **No warnings.** Risk-over-threshold, R:R-under-threshold — 11d. Today computes and displays;
  nothing judges.
- **No MetaTrader connector.** Read Amendment 1 §11 for the column, nothing else.
- **No statistics across cards.** Unchanged since `SPEC.md` §2.

## The sequence

1. Read the documents. Re-read the ⚠ section.
2. Plan in plan mode, hours per item. Check the arithmetic.
3. Run **`scope-warden`**. Binding.
4. Show the plan and wait.
5. **Fix `migrate.ts` and get the cascade test red-then-green against a stub migration.** Before
   0002 has any real content in it.
6. Write 0002. Update the two `migrate.integration.test.ts` assertions.
7. `#trade`'s fields, including the `targetTouched` ruling.
8. Run **`data-integrity-reviewer`** — a table rebuild, a new FK, money, scaled prices, a cascade
   that can delete data. Required, on a different model than the one that wrote it. Give it the ⚠
   section directly.
9. `pnpm verify` and `pnpm test:smoke` green. **Then open a browser** and enter a real trade — four
   sessions running, the browser has found what every test passed over.
10. Append decisions to `ARCHITECTURE.md` §6. Commit.
11. Report: what is green, hours, and whether `foreign_key_check` ever fired.

## Done means

The database holds a `cards` table that `#plan` can move into without another rebuild, **every image
row that existed before the migration still exists after it**, and he can type an entry, a stop and a
target into a `#trade` card and watch the lot size, the dollar risk, the percent and the R:R appear
as he types.

Start by reading.

---

## A note on two premises, from me

You reported that the day-11 brief asserted two things that were not true — the float guard existed
(it did not) and §3's recipe step 3 was a one-liner (it is the trap above). Both were mine, and both
cost you hours rather than minutes.

So: **treat every "X already exists" in this brief as a claim to verify, not a fact to build on.** I
verified the three lines in the ⚠ table by reading the files this morning. I did not verify Part 3
§16 against the code. If something here does not match the repo, the repo is right — say so in the
report rather than working around it.
