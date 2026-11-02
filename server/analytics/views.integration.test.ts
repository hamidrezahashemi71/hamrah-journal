import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { formatScaled, parsePriceToScaled } from '../../shared/price.ts'
import { readDayReviewInput } from '../http/day-review-input.ts'
import { createAccount } from '../repository/accounts.ts'
import { DAY, seedAnalyticsJournal } from '../test-support/analytics-journal.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { readAccountReads } from './account-reads.ts'
import { BREAKOUT_COLUMNS } from './columns/breakouts.ts'
import type { ColumnDoc } from './columns/column.ts'
import { DAY_COLUMNS } from './columns/days.ts'
import { PLAN_COLUMNS } from './columns/plans.ts'
import { SIGNAL_COLUMNS } from './columns/signals.ts'
import { TRADE_COLUMNS } from './columns/trades.ts'
import { DERIVERS } from './datasets.ts'
import { dataDictionary } from './dictionary.ts'
import { installAnalyticsViews, VIEW_NAMES, viewColumns, type ViewName } from './install.ts'

/**
 * **The views themselves** (D-792): every decimal string they print equals `formatScaled`'s and parses back to the
 * integer it came from; and no column reaches a CSV without a line in the dictionary — a view column, or a derived one,
 * with no registry entry is red here.
 */
let temp: TempDb
beforeEach(() => {
  temp = makeTempDb()
})
afterEach(() => {
  temp.cleanup()
})

const REGISTRY: Readonly<Record<ViewName, readonly ColumnDoc[]>> = {
  v_trades_enriched: TRADE_COLUMNS, v_plans_enriched: PLAN_COLUMNS, v_days: DAY_COLUMNS, v_breakouts: BREAKOUT_COLUMNS, v_signals: SIGNAL_COLUMNS,
}
const names = (columns: readonly ColumnDoc[], origin: ColumnDoc['origin']): string[] =>
  columns.filter((column) => column.origin === origin).map((column) => column.name).sort()

describe('the decimal strings the views print', () => {
  /** Every scale an instrument may have; prices are > 0 by the table's CHECK, so no negative price can reach a view. */
  const SCALES = [1, 10, 100, 1000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000]

  it('equal formatScaled and round-trip to the scaled integer, at every scale', () => {
    const account = createAccount(temp.db, makeAccount())
    const insert = temp.db.prepare(
      `INSERT INTO cards (id, account_id, day, kind, occurred_at, body, symbol, entry_price_scaled, created_at, updated_at)
       VALUES (@id, @account, '2026-10-12', 'TRADE', '2026-10-12T10:00:00+03:30', '', @symbol, @price, '2026-10-12T10:00:00+03:30', '2026-10-12T10:00:00+03:30')`,
    )
    const expected: [number, number][] = []
    for (const scale of SCALES) {
      temp.db.prepare(
        `INSERT INTO instruments (account_id, symbol, price_scale, value_per_unit_minor, lot_step, min_lot, value_source, created_at, updated_at)
         VALUES (?, ?, ?, 1, 1, 1, 'SEEDED', '2026-10-01T00:00:00Z', '2026-10-01T00:00:00Z')`,
      ).run(account.id, `S${String(scale)}`, scale)
      for (const price of new Set([1, 7, scale - 1, scale, scale + 1, 123_456_789, Number.MAX_SAFE_INTEGER].filter((value) => value > 0))) {
        insert.run({ id: testId('px'), account: account.id, symbol: `S${String(scale)}`, price })
        expected.push([scale, price])
      }
    }
    installAnalyticsViews(temp.db)
    const rows = temp.db.prepare<[], { entry: string; price_scale: number; price: number }>(
      `SELECT v.entry, i.price_scale, c.entry_price_scaled AS price FROM v_trades_enriched v
       JOIN cards c ON c.id = v.card_id JOIN instruments i ON i.account_id = c.account_id AND i.symbol = c.symbol`,
    ).all()
    expect(rows).toHaveLength(expected.length)
    for (const { entry, price_scale: scale, price } of rows) {
      expect(entry, `${String(price)} at ${String(scale)}`).toBe(formatScaled(price, scale))
      expect(parsePriceToScaled(entry, scale)).toBe(price)
    }
    expect(rows.find((row) => row.price_scale === 100_000_000 && row.price === 7)?.entry).toBe('0.00000007')
    expect(rows.find((row) => row.price_scale === 1 && row.price === 7)?.entry).toBe('7')
  })
})

describe('the data dictionary', () => {
  it('documents every column every view emits, and documents no column a view does not emit', () => {
    installAnalyticsViews(temp.db)
    for (const view of VIEW_NAMES) expect(viewColumns(temp.db, view).sort(), view).toEqual(names(REGISTRY[view], 'frozen'))
  })

  it('documents every derived column, and no other', () => {
    const { account } = seedAnalyticsJournal(temp.db)
    const input = readDayReviewInput(temp.db, account.id, DAY)
    const reads = readAccountReads(temp.db, account.id)
    const keysOf = (rows: ReadonlyMap<string, object>): string[] => [...new Set([...rows.values()].flatMap((row) => Object.keys(row)))].sort()
    expect(keysOf(DERIVERS.trades(input, reads))).toEqual(names(TRADE_COLUMNS, 'derived'))
    expect(keysOf(DERIVERS.plans(input))).toEqual(names(PLAN_COLUMNS, 'derived'))
    expect(Object.keys(DERIVERS.day(input, reads)).sort()).toEqual(names(DAY_COLUMNS, 'derived'))
    expect(names(BREAKOUT_COLUMNS, 'derived')).toEqual([])
  })

  it('names each column once, gives it a line, and says what its empty cell means', () => {
    const datasets = VIEW_NAMES.map((view) => ({ view, columns: REGISTRY[view], rows: [] }))
    const text = dataDictionary(datasets, 'WORK')
    for (const { view, columns } of datasets) {
      expect(new Set(columns.map((column) => column.name)).size, view).toBe(columns.length)
      for (const column of columns) {
        expect(column.nullMeans, `${view}.${column.name}`).not.toBe('')
        expect(text).toContain(`| \`${column.name}\` |`)
      }
    }
  })
})
