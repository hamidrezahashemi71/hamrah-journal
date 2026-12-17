import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEALS } from '../../server/test-support/deals-snapshot.ts'
import { makeCardOfKind } from '../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../card-kinds/index.ts'
import { cardsOfKind } from '../card-kinds/link.ts'
import type { Deal } from '../schemas/deal.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { proposeSync, type SyncInput } from './propose.ts'
import { NO_FRAME, NO_READING } from '../../server/test-support/instrument-row.ts'

/**
 * **One engine over many days — "sync what's missing"** (day 23B-2). The day sync is `proposeSync` with the tab
 * alone in scope (`propose.test.ts` holds it unchanged); these cases put several days in scope, where a `#trade`
 * row on one day and the `#result` row that settles it on the next sit in the **same** preview, and so link in the
 * same write. His machine is in Tehran and the clock in `DEALS` is measured at +03:00, as in `propose.test.ts`.
 */

const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const GOLD: Instrument = {
  account_id: 'acct-his', ...NO_READING, ...NO_FRAME,
  symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30',
  confirmed_login: null, fill_login: null, fill_ticket: null, fill_open_price_scaled: null,
  fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
}
const ACCOUNT = 'acct-his'
/** The broker's 10-06 midnight, on its own clock encoded as UTC. */
const BROKER_MIDNIGHT = 1_791_244_800

const deal = (overrides: Partial<Deal>): Deal => ({
  ticket: 'DEAL:900000001', order: 900_000_001, position_id: 777, symbol: 'XAUUSD', deal_type: 'BUY',
  entry: 'IN', price_scale: 100, price_scaled: 414_000, volume_lots_hundredths: 1, commission_minor: -7,
  swap_minor: 0, profit_minor: 0, fee_minor: 0, broker_time_unix: BROKER_MIDNIGHT + 43_200, ...overrides,
})
/** Opened at noon on the broker's 10-05, closed at noon on its 10-06: two local days, one position. */
const OPEN = deal({ broker_time_unix: BROKER_MIDNIGHT - 43_200 })
const CLOSE = deal({ ticket: 'DEAL:900000002', order: 900_000_002, deal_type: 'SELL', entry: 'OUT', profit_minor: 500 })

function input(overrides: Partial<SyncInput> = {}): SyncInput {
  return {
    snapshot: { ...DEALS, deals: [OPEN, CLOSE], orders: [] }, instruments: [GOLD], binding: 'matching',
    ticketed: [], deletedTicketed: [], openPlans: [], closedPlanIds: [], executorTickets: [], clockHistory: [], stopReads: null, balanceFacts: null, scopeCards: [], inScope: (day) => day >= '2026-10-05', ...overrides,
  }
}

function rowsOf(overrides: Partial<SyncInput> = {}) {
  const proposal = proposeSync(input(overrides))
  if (!proposal.ok) throw new Error(`refused: ${JSON.stringify(proposal.refusal)}`)
  return proposal.rows
}

describe('sync what is missing — every day in scope', () => {
  it('writes each row on its own day, and settles the next day’s close with the trade row of the day before', () => {
    const rows = rowsOf()
    expect(rows.map((row) => [row.ticket, row.kind, row.day, row.choice])).toEqual([
      ['DEAL:900000001', 'TRADE', '2026-10-05', 'write'],
      ['DEAL:900000002', 'RESULT', '2026-10-06', 'write'],
    ])
    expect(cardsOfKind(rows, 'RESULT')[0]?.settles).toEqual({ row_ticket: 'DEAL:900000001' })
  })

  it('leaves a day out of scope out of the rows — the opening before it then reads as unrecorded, on skip', () => {
    const rows = rowsOf({ inScope: (day) => day >= '2026-10-06' })
    expect(rows.map((row) => [row.ticket, row.settles, row.choice])).toEqual([
      ['DEAL:900000002', { opening: 'unrecorded', day: '2026-10-05' }, 'skip'],
    ])
  })

  /**
   * **A close whose opening is before the account opened** (`data-integrity-reviewer`, 23B-2): the initial balance holds
   * its entry, so no `#trade` will ever exist for it. Held back as `unrecorded`, it could never be cleared and the badge
   * could never reach ✅; it is written, ticked, and says why it has no trade.
   */
  it('writes a close whose opening is before the account opened, ticked, saying so', () => {
    const rows = rowsOf({ inScope: (day) => day >= '2026-10-06', openedOn: '2026-10-06' })
    expect(rows.map((row) => [row.ticket, row.settles, row.choice])).toEqual([
      ['DEAL:900000002', { opening: 'before-opened', day: '2026-10-05' }, 'write'],
    ])
  })

  it('compares a row only with the cards filed on its own day', () => {
    // He typed a +5.00 result on 10-05: the same net as the 10-06 close, but on another day — not its twin.
    const typed = makeCardOfKind(ACCOUNT, CARD_KINDS.RESULT, {
      id: 'typed', day: '2026-10-05', occurred_at: '2026-10-05T18:00:00+03:30', profit_minor: 493, loss_minor: 0,
    })
    expect(cardsOfKind(rowsOf({ scopeCards: [typed] }), 'RESULT').map((row) => [row.twin, row.choice])).toEqual([[null, 'write']])

    // The same card filed on 10-06 is its twin, and unticks it (D-336).
    const sameDay = { ...typed, day: '2026-10-06', occurred_at: '2026-10-06T18:00:00+03:30' }
    expect(cardsOfKind(rowsOf({ scopeCards: [sameDay] }), 'RESULT').map((row) => row.choice)).toEqual(['skip'])
  })
})
