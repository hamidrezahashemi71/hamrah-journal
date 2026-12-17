import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEALS, DEALS_CLOCK_STUCK } from '../../server/test-support/deals-snapshot.ts'
import { makeCardOfKind } from '../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../card-kinds/index.ts'
import { proposeSync } from '../day-sync/propose.ts'
import type { Card } from '../schemas/card.ts'
import type { DealsSnapshot } from '../schemas/deal.ts'
import type { Instrument } from '../schemas/instrument.ts'
import { compareBalances, reconcile, type History } from './reconcile.ts'
import { NO_FRAME, NO_READING } from '../../server/test-support/instrument-row.ts'

/**
 * **The reconciliation against his own 2026-10-06** (day 23B-2). `DEALS` holds three openings (commission -0.07,
 * -0.01, -1.13), two closes (nets +5.19 and -189.37) and his ten opening deposits; his initial balance is 10,000.00.
 * With nothing synced, MetaTrader is ahead of the journal by exactly those five deals, and the causes say so.
 */

const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const instrument = (symbol: string, price_scale: number, value_per_unit_minor: number): Instrument => ({
  account_id: 'acct-his', ...NO_READING, ...NO_FRAME,
  symbol, price_scale, value_per_unit_minor, lot_step: 1, min_lot: 1, value_source: 'SEEDED',
  created_at: '2026-09-12T00:00:00+03:30', updated_at: '2026-09-12T00:00:00+03:30',
  confirmed_login: null, fill_login: null, fill_ticket: null, fill_open_price_scaled: null,
  fill_close_price_scaled: null, fill_volume_lots_hundredths: null, fill_profit_minor: null,
})
const JOURNAL = [instrument('XAUUSD', 100, 10_000), instrument('US30', 10, 100)]
const INITIAL = 1_000_000
/** What MetaTrader holds after his five deals of the fixture: 10,000.00 − 1.21 + 5.19 − 189.37. */
const MT5_AFTER = INITIAL - 121 + 519 - 18_937

function history(overrides: { snapshot?: DealsSnapshot; ticketed?: Card[]; scopeCards?: Card[]; initial?: number } = {}): History {
  const snapshot = overrides.snapshot ?? DEALS
  const ticketed = overrides.ticketed ?? []
  const scopeCards = overrides.scopeCards ?? []
  const proposal = proposeSync({
    snapshot, instruments: JOURNAL, binding: 'matching', ticketed, deletedTicketed: [], openPlans: [], closedPlanIds: [], executorTickets: [], clockHistory: [], stopReads: null, balanceFacts: null,
    scopeCards, inScope: (day) => day >= '2026-10-06',
  })
  return { state: 'read', snapshot, proposal, ticketed, scopeCards, openedOn: '2026-10-06', initialBalanceMinor: overrides.initial ?? INITIAL, clockHistory: [] }
}

describe('the badge', () => {
  it('is ✅ only when the two balances are equal to the cent', () => {
    expect(compareBalances(992_792, 992_792)).toEqual({ state: 'reconciled', journal_minor: 992_792, mt5_minor: 992_792 })
    expect(compareBalances(992_792, 992_793)).toBeNull()
    expect(reconcile(992_792, 992_793, { state: 'unread', detail: 'x' }).state).toBe('differs')
  })

  it('keeps the difference when the history could not be read, and says the causes are unknown', () => {
    expect(reconcile(INITIAL, MT5_AFTER, { state: 'unread', detail: 'the terminal is not running' })).toEqual({
      state: 'differs', journal_minor: INITIAL, mt5_minor: MT5_AFTER, difference_minor: MT5_AFTER - INITIAL,
      causes: [], causes_unknown: { reason: 'history', detail: 'the terminal is not running' }, unexplained_minor: MT5_AFTER - INITIAL,
    })
  })
})

describe('the causes it can prove', () => {
  it('names every unsynced deal with the money it moves, and they explain the difference to the cent', () => {
    const result = reconcile(INITIAL, MT5_AFTER, history())
    if (result.state !== 'differs') throw new Error(result.state)
    expect(result.causes.map((cause) => [cause.cause, cause.ticket, cause.effect_minor])).toEqual([
      ['unsynced', 'DEAL:341997839', -7],
      ['unsynced', 'DEAL:342046468', -1],
      ['unsynced', 'DEAL:342074340', -113],
      ['unsynced', 'DEAL:342001982', 519],
      ['unsynced', 'DEAL:342133428', -18_937],
    ])
    expect([result.causes_unknown, result.unexplained_minor]).toEqual([null, 0])
  })

  /**
   * His typed card is already in the journal's balance, so only what the deal differs from it by is missing money
   * (`data-integrity-reviewer`, 23B-2): the same net is a cause of 0.00, and the causes still explain to the cent.
   */
  it('says which unsynced row it may not write by itself — a #result he typed is kept, and only the part it differs by is missing', () => {
    const typed = makeCardOfKind('acct', CARD_KINDS.RESULT, { day: '2026-10-06', occurred_at: '2026-10-06T12:15:00+03:30', profit_minor: 519, loss_minor: 0 })
    const same = reconcile(INITIAL + 519, MT5_AFTER, history({ scopeCards: [typed] }))
    if (same.state !== 'differs') throw new Error(same.state)
    expect(same.causes.find((cause) => cause.ticket === 'DEAL:342001982')).toMatchObject({ cause: 'unsynced', held_back: 'twin', effect_minor: 0 })
    expect(same.unexplained_minor).toBe(0)

    const typo = { ...typed, profit_minor: 520 }
    const off = reconcile(INITIAL + 520, MT5_AFTER, history({ scopeCards: [typo] }))
    if (off.state !== 'differs') throw new Error(off.state)
    expect(off.causes.find((cause) => cause.ticket === 'DEAL:342001982')?.effect_minor).toBe(-1)
    expect(off.unexplained_minor).toBe(0)
  })

  it('names a deposit or a withdrawal after the first trade, never absorbing it', () => {
    const withdrawal = { ticket: 'DEAL:400000001', broker_time_unix: 1_791_304_300, amount_minor: -50_000 }
    const snapshot = { ...DEALS, balance_deals: [...DEALS.balance_deals, withdrawal] }
    const result = reconcile(INITIAL, MT5_AFTER - 50_000, history({ snapshot }))
    if (result.state !== 'differs') throw new Error(result.state)
    expect(result.causes.filter((cause) => cause.cause === 'balance-operation')).toEqual([
      { cause: 'balance-operation', ticket: 'DEAL:400000001', broker_time: '2026-10-06T16:31:40', effect_minor: -50_000 },
    ])
    expect(result.unexplained_minor).toBe(0)
  })

  it('names all ten opening deposits when the initial balance is not their sum to the cent', () => {
    const result = reconcile(INITIAL + 1, MT5_AFTER, history({ initial: INITIAL + 1 }))
    if (result.state !== 'differs') throw new Error(result.state)
    expect(result.causes.filter((cause) => cause.cause === 'balance-operation')).toHaveLength(10)
  })

  it('names a #result whose money is not its deal’s, with both figures', () => {
    const edited = makeCardOfKind('acct', CARD_KINDS.RESULT, { id: 'his', mt5_ticket: 'DEAL:342001982', profit_minor: 526, loss_minor: 0 })
    const result = reconcile(INITIAL + 526, MT5_AFTER, history({ ticketed: [edited] }))
    if (result.state !== 'differs') throw new Error(result.state)
    expect(result.causes.filter((cause) => cause.cause === 'result-differs')).toEqual([
      { cause: 'result-differs', ticket: 'DEAL:342001982', card_id: 'his', recorded_minor: 526, deal_minor: 519, effect_minor: -7 },
    ])
  })

  it('names a deal the journal refuses — a fee — with the money it moved', () => {
    const [, close] = DEALS.deals
    const snapshot = { ...DEALS, deals: DEALS.deals.map((deal) => (deal === close ? { ...deal, fee_minor: -10 } : deal)) }
    const result = reconcile(INITIAL, MT5_AFTER - 10, history({ snapshot }))
    if (result.state !== 'differs') throw new Error(result.state)
    expect(result.causes.filter((cause) => cause.cause === 'refused')).toEqual([
      { cause: 'refused', ticket: 'DEAL:342001982', symbol: 'XAUUSD', reason: 'fee-charged', effect_minor: 509 },
    ])
  })

  it('cannot list the deals by day on an unmeasured clock, and says so', () => {
    const result = reconcile(INITIAL, MT5_AFTER, history({ snapshot: DEALS_CLOCK_STUCK }))
    if (result.state !== 'differs') throw new Error(result.state)
    expect(result.causes_unknown?.reason).toBe('clock')
  })
})
