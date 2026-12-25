import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from '../repository/accounts.ts'
import { INSTANT, makeAccount, makeCard, POSITION } from '../test-support/fixtures.ts'
import { NO_EVIDENCE, NO_FRAME, NO_READING } from '../test-support/instrument-row.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **What migration 0002 was for**: a `cards` table `#plan` can move into without another rebuild.
 *
 * Every assertion here goes through raw SQL rather than the repository, and that is the point.
 * `#plan` is not in the registry until 11c, so `CardSchema` refuses it and nothing above the DDL
 * can reach these columns yet. The claim being tested is about the **table**: that when the
 * registry gains a fifth kind, the schema is already waiting for it.
 *
 * Get this wrong and the cost is not a bug — it is a second full rebuild of `cards`, which is the
 * cascade hazard in `migrate-rebuild.integration.test.ts` run a second time against a journal with
 * more in it.
 */

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

/** Straight to SQLite, bypassing Zod — see the note above. Columns come from the fixture. */
function insertCard(values: Record<string, unknown>): Record<string, unknown> {
  const row: Record<string, unknown> = { ...makeCard(''), ...values }
  const columns = Object.keys(row)

  temp.db
    .prepare(
      `INSERT INTO cards (${columns.join(', ')})
       VALUES (${columns.map((column) => `@${column}`).join(', ')})`,
    )
    .run(row)

  return row
}

function seedAccount(): string {
  return createAccount(temp.db, makeAccount()).id
}

describe('the room made for the fifth card kind', () => {
  it('accepts a PLAN row — the widened kind CHECK is already in the table', () => {
    const accountId = seedAccount()

    expect(() => {
      insertCard({ account_id: accountId, kind: 'PLAN', timeframe: null })
    }).not.toThrow()
  })

  /**
   * The owner asked for this explicitly: a plan card carries a timeframe. 0001's CHECK named two
   * kinds, so without the widening a plan would have been refused a field it is meant to have —
   * and a CHECK cannot be widened by `ALTER`, so the fix would have been another rebuild.
   */
  it('accepts a timeframe on a PLAN, which 0001 would have refused', () => {
    const accountId = seedAccount()

    expect(() => {
      insertCard({ account_id: accountId, kind: 'PLAN', timeframe: 'H4' })
    }).not.toThrow()
  })

  it('accepts a full position on a PLAN', () => {
    const accountId = seedAccount()

    expect(() => {
      insertCard({ account_id: accountId, kind: 'PLAN', timeframe: 'M15', ...POSITION })
    }).not.toThrow()
  })

  /**
   * `plan_source` is the column that forced the rebuild to be today rather than in 11c: its CHECK
   * is kind-conditional, and SQLite cannot add one of those with `ALTER TABLE`.
   *
   * Correction 2026-09-17: the last clause is false on SQLite 3.53.4; see
   * `sqlite-add-column-check.integration.test.ts` and `CLAIMS_AUDIT.md` finding #1.
   */
  it.each(['PENDING_ORDER', 'OPEN_POSITION'])('accepts plan_source %s on a PLAN', (source) => {
    const accountId = seedAccount()

    expect(() => {
      insertCard({ account_id: accountId, kind: 'PLAN', timeframe: null, plan_source: source })
    }).not.toThrow()
  })
})

describe('a trade linked to the plan it came from', () => {
  function seedPlanAndTrade(): { accountId: string; planId: string; tradeId: string } {
    const accountId = seedAccount()
    const plan = insertCard({ account_id: accountId, kind: 'PLAN', timeframe: 'M15', ...POSITION })
    const trade = insertCard({
      account_id: accountId,
      kind: 'TRADE',
      timeframe: 'M15',
      ...POSITION,
      from_plan_card_id: plan.id,
    })

    return { accountId, planId: plan.id as string, tradeId: trade.id as string }
  }

  it('holds the link', () => {
    const { planId, tradeId } = seedPlanAndTrade()

    const row = temp.db
      .prepare('SELECT from_plan_card_id FROM cards WHERE id = ?')
      .get(tradeId) as { from_plan_card_id: string | null }

    expect(row.from_plan_card_id).toBe(planId)
  })

  /**
   * **`ON DELETE SET NULL`, and never `CASCADE`.**
   *
   * This is the single most important thing in the link, and it is one word in the DDL. Deleting a
   * plan must not take the executed trade with it: the trade is what actually happened, it moved
   * real money, and it has a Result card pointing at the same event. `CASCADE` here would make
   * tidying up a stale plan silently delete a record of a trade — data loss with a plausible
   * cause, which is the hardest kind to notice.
   */
  it('survives its plan being deleted, with the link cleared', () => {
    const { planId, tradeId } = seedPlanAndTrade()

    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(planId)

    const trade = temp.db.prepare('SELECT id, from_plan_card_id FROM cards WHERE id = ?').get(tradeId) as
      | { id: string; from_plan_card_id: string | null }
      | undefined

    expect(trade).toBeDefined()
    expect(trade?.from_plan_card_id).toBeNull()
  })

  /** Deleting the account still takes everything, because that cascade is unchanged. */
  it('still goes when its account does', () => {
    const { accountId } = seedPlanAndTrade()

    temp.db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId)

    const remaining = temp.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }
    expect(remaining.n).toBe(0)
  })
})

describe('the instruments table', () => {
  /**
   * The figures every journal held before 0027, written by hand here and checked against a real fill of his: 0.02
   * lot XAUUSD, 4394.12 -> 4389.41, profit $9.42. In these integers, `471 x 2 x 10000 / (100 x 100)` = `942` minor units.
   *
   * Asserted rather than assumed because they are the multipliers every position size he ever
   * takes is computed from: a mis-seeded `value_per_unit_minor` would size every trade wrong, by a
   * constant factor, invisibly.
   *
   * **Rewritten in INSTR-1.** This read the ONE global row migration 0002 seeded, with 0002's timestamps. Since 0027
   * there is no such row: a definition is an account's. What is asserted now is the row the fixture database gives a
   * test's account (`temp-db.ts`, from `shared/definitions-before-0027.ts`) — the same four figures, by hand, so a
   * wrong number in that record of the past goes red here. What 0027 itself carries over, from the rows 0002 and 0013
   * really seeded, is `migrate-instruments-per-account.integration.test.ts`.
   */
  it('gives a test’s account XAUUSD with the values the calculator is checked against', () => {
    const accountId = seedAccount()
    // Gold's row by name: US30 joined on day 22 (0013), and its own row is pinned by hand in
    // `instruments.integration.test.ts`. A whole-table read here would be asserting a table of one.
    const row = temp.db.prepare("SELECT * FROM instruments WHERE account_id = ? AND symbol = 'XAUUSD'").all(accountId)

    expect(row).toEqual([
      {
        account_id: accountId,
        symbol: 'XAUUSD',
        price_scale: 100,
        value_per_unit_minor: 10_000,
        lot_step: 1,
        min_lot: 1,
        value_source: 'SEEDED',
        // NULL on purpose: no terminal has confirmed it and no fill has proved it, and recording either here would
        // be inventing evidence (0010, 0011) — and no terminal was read for it (0027's six), and he typed no frame (0094's two).
        ...NO_EVIDENCE,
        ...NO_READING,
        ...NO_FRAME,
        created_at: INSTANT,
        updated_at: INSTANT,
      },
    ])
  })

  /**
   * **New in INSTR-1, and the other half of the rewrite above.** Every migration run on an empty journal leaves NO
   * definition: 0002 and 0013 seed two global rows and 0027 carries them to each account holding a priced card —
   * of which an empty journal has none. A new account starts with nothing, and its symbols come from its terminal.
   */
  it('holds no definition at all after every migration has run on a journal with no account', () => {
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM instruments').get()).toEqual({ n: 0 })
  })

  it('gives a real journal’s new account no definition — only the test database’s trigger does', () => {
    const real = makeTempDb('none')
    try {
      const accountId = createAccount(real.db, makeAccount()).id
      expect(real.db.prepare('SELECT COUNT(*) AS n FROM instruments WHERE account_id = ?').get(accountId)).toEqual({ n: 0 })
      // A real journal's twenty-one triggers are 0059's append-only guard on the lesson log (D-916), 0060's freeze of a trade's
      // five answers (D-935), 0067's written-once card ref (D-975), 0068's written-once trigger lock (D-978), 0071's
      // final typed risk (D-1002), 0076's freeze of what brought him in (D-1024), 0078's two holding an order's
      // replacement to its own plan (D-1033), 0096's two holding a second half to its own plan (D-1235), 0086's five keeping a doubt's settlement and its decisions (D-1102), 0088's
      // five keeping a pause a fact (D-1119), and 0092's keeping a bulk change's rows final (D-1186) — none defines an instrument.
      expect(real.db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' ORDER BY name").all()).toEqual([
        { name: 'card_ref_is_written_once' }, { name: 'card_revisions_batch_rows_are_final' }, { name: 'day_pauses_are_facts' }, { name: 'day_pauses_are_never_replaced' },
        { name: 'day_pauses_end_once' }, { name: 'day_pauses_go_only_with_their_account' }, { name: 'day_pauses_never_overlap' },
        { name: 'entry_triggers_are_frozen' }, { name: 'executor_doubt_is_kept' },
        { name: 'executor_found_is_never_a_doubt_again' },
        { name: 'executor_part_of_same_plan_on_insert' }, { name: 'executor_part_of_same_plan_on_update' }, { name: 'executor_replaces_same_plan_on_insert' },
        { name: 'executor_replaces_same_plan_on_update' }, { name: 'executor_settlements_are_never_replaced' },
        { name: 'executor_settlements_are_never_rewritten' }, { name: 'executor_settlements_go_only_with_their_order' },
        { name: 'lesson_impression_is_append_only' }, { name: 'risk_typed_is_final' },
        { name: 'trade_context_answers_are_frozen' }, { name: 'trigger_required_is_written_once' },
      ])
    } finally {
      real.cleanup()
    }
  })

  it('refuses a card naming a symbol that is not in the table', () => {
    const accountId = seedAccount()

    expect(() => {
      insertCard({ account_id: accountId, kind: 'TRADE', ...POSITION, symbol: 'BTCUSD' })
    }).toThrow(/FOREIGN KEY/i)
  })

  /** 0027's composite reference: a symbol ANOTHER account defines is not one this account's card may name. */
  it('refuses a card naming a symbol only another account defines', () => {
    const defines = seedAccount()
    const doesNot = seedAccount()
    insertInstrument({ account_id: defines })

    expect(() => {
      insertCard({ account_id: doesNot, kind: 'TRADE', ...POSITION, symbol: 'EURUSD' })
    }).toThrow(/FOREIGN KEY/i)
    expect(() => {
      insertCard({ account_id: defines, kind: 'TRADE', ...POSITION, symbol: 'EURUSD' })
    }).not.toThrow()
  })

  it.each(['price_scale', 'value_per_unit_minor', 'lot_step', 'min_lot'])(
    'refuses a %s of zero — every one is a multiplier or a divisor in the position size',
    (column) => {
      expect(() => {
        insertInstrument({ [column]: 0 })
      }).toThrow(/CHECK/)
    },
  )

  it('refuses a value_source outside the three, so an MT5 sync cannot invent a fourth', () => {
    expect(() => {
      insertInstrument({ value_source: 'GUESSED' })
    }).toThrow(/CHECK/)
  })

  it('accepts a further instrument on an account, which is the whole reason it is a table', () => {
    expect(() => {
      insertInstrument({})
    }).not.toThrow()
  })
})

/**
 * A valid further row — EURUSD's figures from `PHASE2_PLAN_CARD_SPEC.md` §4 — with one field bent. On an account of
 * its own unless one is given: since 0027 a row with no account is refused before any CHECK is reached.
 */
function insertInstrument(values: Record<string, unknown>): void {
  const row: Record<string, unknown> = {
    account_id: typeof values.account_id === 'string' ? values.account_id : seedAccount(),
    symbol: 'EURUSD',
    price_scale: 100_000,
    value_per_unit_minor: 10_000_000,
    lot_step: 1,
    min_lot: 1,
    value_source: 'SEEDED',
    created_at: '2026-09-12T00:00:00+03:30',
    updated_at: '2026-09-12T00:00:00+03:30',
    ...values,
  }
  const columns = Object.keys(row)

  temp.db
    .prepare(
      `INSERT INTO instruments (${columns.join(', ')})
       VALUES (${columns.map((column) => `@${column}`).join(', ')})`,
    )
    .run(row)
}
