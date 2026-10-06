import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from './accounts.ts'
import { createCard } from './cards.ts'
import { confirmFromMt5, countCardsPricedBy, getInstrument, listInstruments } from './instruments.ts'
import { createApp } from '../http/app.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

let temp: TempDb

beforeEach(() => {
  temp = makeTempDb()
})

afterEach(() => {
  temp.cleanup()
})

describe('the instruments repository', () => {
  /**
   * Written out by hand rather than read from the migration, because these four numbers are the
   * multipliers every position he ever sizes is computed from. A mis-seeded
   * `value_per_unit_minor` would size every trade wrong by a constant factor, with nothing
   * anywhere to say so — and a test that took its expected value from the migration would agree
   * with the mistake.
   *
   * Checked against a real fill of his: 0.02 lot XAUUSD, 4394.12 -> 4389.41, profit $9.42, which
   * in these integers is `471 x 2 x 10000 / (100 x 100)` = `942` minor units.
   */
  it('reads the seeded XAUUSD row back through the schema', () => {
    expect(listInstruments(temp.db)).toEqual([
      {
        symbol: 'XAUUSD',
        price_scale: 100,
        value_per_unit_minor: 10_000,
        lot_step: 1,
        min_lot: 1,
        value_source: 'SEEDED',
        confirmed_login: null,
        created_at: '2026-09-12T00:00:00+03:30',
        updated_at: '2026-09-12T00:00:00+03:30',
      },
    ])
  })

  /**
   * Migration 0010 adds `confirmed_login` to a table that already had a row. The seeded row is
   * `SEEDED`, so a NULL login satisfies the new CHECK and no backfill was needed — and the row must
   * come through the ALTER with every figure untouched.
   */
  it('carries the seeded row through 0010 with no login and no figure moved', () => {
    const row = getInstrument(temp.db, 'XAUUSD')
    expect(row?.confirmed_login).toBeNull()
    expect(row?.value_per_unit_minor).toBe(10_000)
  })

  it('finds one by symbol', () => {
    expect(getInstrument(temp.db, 'XAUUSD')?.price_scale).toBe(100)
  })

  /** Null, not a throw: "no such symbol" is an answer, and the caller decides what to say. */
  it('returns null for a symbol that is not there', () => {
    expect(getInstrument(temp.db, 'BTCUSD')).toBeNull()
  })

  it('is case-sensitive, because the symbol is the primary key and the foreign key', () => {
    expect(getInstrument(temp.db, 'xauusd')).toBeNull()
  })
})

describe('confirmFromMt5', () => {
  const AT = '2026-10-06T14:45:00+03:30'
  const LOGIN = 53_196_379

  /**
   * **The guarantee, stated as the thing it must never do.** The risk figures are derived, never stored
   * (D-003), so moving `value_per_unit_minor` would retroactively change the money at risk shown on every
   * card already written. This function has no parameter that could — the count of affected cards is read
   * from the journal by `countCardsPricedBy` and never quoted from memory, because it moves.
   */
  it('moves the source label and not one figure', () => {
    const before = getInstrument(temp.db, 'XAUUSD')
    const after = confirmFromMt5(temp.db, 'XAUUSD', LOGIN, AT)

    expect(after?.value_source).toBe('MT5')
    expect(after?.updated_at).toBe(AT)
    expect({
      price_scale: after?.price_scale,
      value_per_unit_minor: after?.value_per_unit_minor,
      lot_step: after?.lot_step,
      min_lot: after?.min_lot,
      created_at: after?.created_at,
    }).toEqual({
      price_scale: before?.price_scale,
      value_per_unit_minor: before?.value_per_unit_minor,
      lot_step: before?.lot_step,
      min_lot: before?.min_lot,
      created_at: before?.created_at,
    })
  })

  /** The point of migration 0010: a confirmation that cannot say whose terminal made it is not evidence. */
  it('records the login the figures were checked against', () => {
    expect(confirmFromMt5(temp.db, 'XAUUSD', LOGIN, AT)?.confirmed_login).toBe(LOGIN)
  })

  it('names the new login when a different terminal confirms it later', () => {
    confirmFromMt5(temp.db, 'XAUUSD', 53_080_421, AT)
    expect(confirmFromMt5(temp.db, 'XAUUSD', LOGIN, AT)?.confirmed_login).toBe(LOGIN)
  })

  it('touches no other row', () => {
    confirmFromMt5(temp.db, 'XAUUSD', LOGIN, AT)
    expect(listInstruments(temp.db)).toHaveLength(1)
  })

  /** Null rather than a silent no-op, so a caller cannot report success for a symbol it never wrote. */
  it('returns null for a symbol that is not there, and writes nothing', () => {
    expect(confirmFromMt5(temp.db, 'BTCUSD', LOGIN, AT)).toBeNull()
    expect(getInstrument(temp.db, 'XAUUSD')?.value_source).toBe('SEEDED')
  })

  it('is idempotent — confirming an already-confirmed row is not an error', () => {
    confirmFromMt5(temp.db, 'XAUUSD', LOGIN, AT)
    expect(confirmFromMt5(temp.db, 'XAUUSD', LOGIN, '2026-10-07T09:00:00+03:30')?.value_source).toBe('MT5')
  })
})

/**
 * **Migration 0010's CHECK, proven in both directions it forbids.**
 *
 * `confirmFromMt5` cannot reach either state — it writes both columns in one statement — so these go
 * through raw SQL on purpose. The schema is what has to refuse, not the one function that happens to be
 * careful today (CLAUDE.md rule 4). Each was watched fail for the reason it states before being written
 * as a passing expectation.
 */
describe('a confirmation and its login cannot come apart', () => {
  const refuses = /CHECK constraint failed/

  it('refuses MT5 with no login named', () => {
    expect(() => temp.db.exec(`UPDATE instruments SET value_source = 'MT5' WHERE symbol = 'XAUUSD'`)).toThrow(refuses)
  })

  it('refuses a login on a row MetaTrader never confirmed', () => {
    expect(() =>
      temp.db.exec(`UPDATE instruments SET confirmed_login = 53196379 WHERE symbol = 'XAUUSD'`),
    ).toThrow(refuses)
  })

  /** A hand-corrected figure is not a broker-checked one, whatever was read first (0010's note). */
  it('refuses a login on a hand-corrected row', () => {
    expect(() =>
      temp.db.exec(
        `UPDATE instruments SET value_source = 'MANUAL', confirmed_login = 53196379 WHERE symbol = 'XAUUSD'`,
      ),
    ).toThrow(refuses)
  })

  it('refuses a login that is not a real account number', () => {
    expect(() =>
      temp.db.exec(`UPDATE instruments SET value_source = 'MT5', confirmed_login = 0 WHERE symbol = 'XAUUSD'`),
    ).toThrow(refuses)
  })

  it('allows the pair together, and allows it being cleared again', () => {
    temp.db.exec(`UPDATE instruments SET value_source = 'MT5', confirmed_login = 53196379 WHERE symbol = 'XAUUSD'`)
    expect(getInstrument(temp.db, 'XAUUSD')?.confirmed_login).toBe(53_196_379)

    temp.db.exec(`UPDATE instruments SET value_source = 'SEEDED', confirmed_login = NULL WHERE symbol = 'XAUUSD'`)
    expect(getInstrument(temp.db, 'XAUUSD')?.confirmed_login).toBeNull()
  })
})

/**
 * **How many cards a change to this row would rewrite — counted, never estimated.**
 *
 * It is the sentence that stands between him and a retroactive rewrite of his own history, so the count
 * itself needs holding. It had no test until now: the only assertion on it was an e2e mock asserting its
 * own number, and the figure quoted in prose had already been wrong twice.
 */
describe('countCardsPricedBy', () => {
  const PRICED = { symbol: 'XAUUSD', entry_price_scaled: 439_412, stop_price_scaled: 438_941, volume_lots_hundredths: 2 } as const

  function accountId(name: string): string {
    return createAccount(temp.db, makeAccount({ name })).id
  }

  it('counts a live card whose risk is computed from the row', () => {
    createCard(temp.db, makeCard(accountId('A'), { kind: 'PLAN', ...PRICED }))
    expect(countCardsPricedBy(temp.db, 'XAUUSD')).toBe(1)
  })

  /** Deleted cards are on no screen; counting them would overstate the damage while looking precise. */
  it('excludes a deleted card', () => {
    const account = accountId('A')
    createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED }))
    createCard(temp.db, makeCard(account, { kind: 'PLAN', ...PRICED, deleted_at: '2026-10-06T10:00:00+03:30' }))
    expect(countCardsPricedBy(temp.db, 'XAUUSD')).toBe(1)
  })

  it.each([
    ['entry', { entry_price_scaled: null }],
    ['stop', { stop_price_scaled: null }],
    ['volume', { volume_lots_hundredths: null }],
  ])('excludes a card with no %s, because no money figure is derived from it', (_what, missing) => {
    createCard(temp.db, makeCard(accountId('A'), { kind: 'PLAN', ...PRICED, ...missing }))
    expect(countCardsPricedBy(temp.db, 'XAUUSD')).toBe(0)
  })

  /**
   * **Zero is not missing, and the count never has to ask.** `IS NOT NULL` treats a volume of 0 as
   * present, while a card with no size derives no money at all — so the two would have to be told apart
   * here if a zero could ever be stored. It cannot, and this pins *both* layers that stop it, because
   * the count runs against the database and would not be protected by the parser alone.
   */
  it('cannot be reached by a zero volume: the repository refuses one', () => {
    expect(() =>
      createCard(temp.db, makeCard(accountId('A'), { kind: 'PLAN', ...PRICED, volume_lots_hundredths: 0 })),
    ).toThrow(/volume_lots_hundredths/)
  })

  it('cannot be reached by a zero volume: the database refuses one too', () => {
    const card = createCard(temp.db, makeCard(accountId('A'), { kind: 'PLAN', ...PRICED }))
    expect(countCardsPricedBy(temp.db, 'XAUUSD')).toBe(1) // the row is really there to be zeroed

    expect(() =>
      temp.db.prepare('UPDATE cards SET volume_lots_hundredths = 0 WHERE id = ?').run(card.id),
    ).toThrow(/CHECK constraint failed/)
  })

  it('excludes a card on another symbol', () => {
    createCard(temp.db, makeCard(accountId('A'), { kind: 'PLAN', ...PRICED }))
    expect(countCardsPricedBy(temp.db, 'EURUSD')).toBe(0)
  })

  /**
   * **The row is global, so the count is too.** On his journal today every one of the affected cards sits
   * on a closed account, and the account he trades now has none — which is precisely the fact the sentence
   * on screen has to be able to express.
   */
  it('counts across every account, not just one', () => {
    createCard(temp.db, makeCard(accountId('closed'), { kind: 'PLAN', ...PRICED }))
    createCard(temp.db, makeCard(accountId('current'), { kind: 'TRADE', ...PRICED }))
    expect(countCardsPricedBy(temp.db, 'XAUUSD')).toBe(2)
  })

  it('is zero for a symbol the journal has never priced', () => {
    expect(countCardsPricedBy(temp.db, 'BTCUSD')).toBe(0)
  })
})

describe('GET /api/instruments', () => {
  it('serves the table the risk calculator cannot work without', async () => {
    const app = createApp({
      db: temp.db,
      mediaRoot: temp.mediaRoot,
      dataRoot: temp.dataRoot,
      backupsRoot: temp.backupsRoot,
    })

    const response = await app.request('/api/instruments')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(listInstruments(temp.db))
  })
})
