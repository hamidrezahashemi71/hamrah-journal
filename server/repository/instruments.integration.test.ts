import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getInstrument, listInstruments } from './instruments.ts'
import { createApp } from '../http/app.ts'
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
        created_at: '2026-09-12T00:00:00+03:30',
        updated_at: '2026-09-12T00:00:00+03:30',
      },
    ])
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
