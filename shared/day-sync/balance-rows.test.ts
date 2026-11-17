import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { DEALS } from '../../server/test-support/deals-snapshot.ts'
import { makeCardOfKind } from '../../server/test-support/fixtures.ts'
import { getCardKind, kindFilledFrom } from '../card-kinds/index.ts'
import { cardsOfKind } from '../card-kinds/link.ts'
import type { BalanceDeal } from '../schemas/deal.ts'
import { proposeSync, type SyncInput } from './propose.ts'

/**
 * **Deposits and withdrawals as `#balance` rows** (day 23B-4), on his own 53196379 read of 10-06: ten deposits of 1,000.00
 * at 09:08:11–09:11:27 broker time, his first trade at 11:35:33, an initial balance of 10,000.00 — the exact-sum rule's
 * own case (D-339). The clock in `DEALS` is measured at +03:00; his machine is in Tehran.
 */

const originalTz = process.env.TZ
beforeAll(() => {
  process.env.TZ = 'Asia/Tehran'
})
afterAll(() => {
  process.env.TZ = originalTz
})

const ACCOUNT = 'acct-his'
const BALANCE_KIND = kindFilledFrom('DEAL', 'balance')?.id ?? 'NOTE'
const FIRST_TRADE = 1_791_286_533
const HIS_INITIAL = 1_000_000
/** A deposit of 500.00 at broker 16:31:40, after his first trade — never part of the initial balance. */
const LATER: BalanceDeal = { ticket: 'DEAL:400000001', broker_time_unix: FIRST_TRADE + 17_767, amount_minor: 50_000 }

function input(overrides: Partial<SyncInput> = {}): SyncInput {
  return {
    snapshot: DEALS, instruments: [], binding: 'matching', ticketed: [], deletedTicketed: [], openPlans: [], closedPlanIds: [], executorTickets: [], clockHistory: [], stopReads: null,
    balanceFacts: { initialBalanceMinor: HIS_INITIAL, readsTheOpening: true }, openedOn: '2026-10-06',
    scopeCards: [], inScope: (day) => day >= '2026-10-06', ...overrides,
  }
}
const withDeposits = (balance_deals: readonly BalanceDeal[]): Partial<SyncInput> => ({ snapshot: { ...DEALS, balance_deals: [...balance_deals] } })

function balanceRowsOf(overrides: Partial<SyncInput> = {}) {
  const proposal = proposeSync(input(overrides))
  if (!proposal.ok) throw new Error(`refused: ${JSON.stringify(proposal.refusal)}`)
  return { rows: cardsOfKind(proposal.rows, BALANCE_KIND), synced: cardsOfKind(proposal.synced, BALANCE_KIND) }
}

describe('the #balance rows of a sync', () => {
  it('is a kind the registry fills from a balance row', () => {
    expect(BALANCE_KIND).toBe('BALANCE')
  })

  /** Acceptance 1: his ten opening deposits ARE the initial balance — synced beside it they would count twice. */
  it('proposes none of his ten opening deposits: they add up to the initial balance exactly', () => {
    expect(balanceRowsOf().rows).toEqual([])
  })

  it('proposes a deposit after the first trade, ticked, on its day, with the broker’s amount, ticket and stamp', () => {
    const [row, ...rest] = balanceRowsOf(withDeposits([...DEALS.balance_deals, LATER])).rows
    expect(rest).toEqual([])
    expect(row).toMatchObject({
      ticket: 'DEAL:400000001', day: '2026-10-06', choice: 'write', clock_assumed: false, opening_sum: null, add: null, deleted: null,
      columns: { amount_minor: 50_000, mt5_ticket: 'DEAL:400000001', mt5_broker_time: '2026-10-06T16:31:40', occurred_at: '2026-10-06T17:01:40+03:30' },
    })
  })

  it('proposes one row for a ticket a read listed twice', () => {
    expect(balanceRowsOf(withDeposits([...DEALS.balance_deals, LATER, LATER])).rows.map((row) => row.ticket)).toEqual([LATER.ticket])
  })

  it('proposes a withdrawal with its sign', () => {
    const [row] = balanceRowsOf(withDeposits([...DEALS.balance_deals, { ...LATER, amount_minor: -50_000 }])).rows
    expect(row?.columns.amount_minor).toBe(-50_000)
  })

  it('offers opening deposits that do not add up to the initial balance unticked, saying what they sum to', () => {
    const { rows } = balanceRowsOf({ balanceFacts: { initialBalanceMinor: 999_999, readsTheOpening: true } })
    expect(rows).toHaveLength(10)
    expect(rows.every((row) => row.choice === 'skip')).toBe(true)
    expect(rows[0]?.opening_sum).toEqual({ sum_minor: 1_000_000, initial_minor: 999_999 })
  })

  it('judges no row as opening money when the read does not reach the opening day — each is ticked', () => {
    const { rows } = balanceRowsOf({ balanceFacts: { initialBalanceMinor: HIS_INITIAL, readsTheOpening: false } })
    expect(rows).toHaveLength(10)
    expect(rows.every((row) => row.choice === 'write' && row.opening_sum === null)).toBe(true)
  })

  it('calls a deposit a live #balance holds already synced — never a second row', () => {
    const held = makeCardOfKind(ACCOUNT, getCardKind('BALANCE'), { mt5_ticket: LATER.ticket })
    const { rows, synced } = balanceRowsOf({ ...withDeposits([...DEALS.balance_deals, LATER]), ticketed: [held] })
    expect([rows, synced]).toEqual([[], [{ ticket: LATER.ticket, kind: 'BALANCE' }]])
  })

  it('offers a deposit whose #balance he deleted unticked, saying so', () => {
    const deleted = makeCardOfKind(ACCOUNT, getCardKind('BALANCE'), { id: 'gone', mt5_ticket: LATER.ticket, deleted_at: '2026-10-07T09:00:00+03:30' })
    const [row] = balanceRowsOf({ ...withDeposits([...DEALS.balance_deals, LATER]), deletedTicketed: [deleted] }).rows
    expect(row).toMatchObject({ choice: 'skip', deleted: { card_id: 'gone', deleted_at: '2026-10-07T09:00:00+03:30' } })
  })

  it('proposes none without the account’s facts — it cannot tell the initial balance’s money from new money', () => {
    expect(balanceRowsOf({ ...withDeposits([...DEALS.balance_deals, LATER]), balanceFacts: null }).rows).toEqual([])
  })

  it('proposes only the tab’s own on a day sync', () => {
    expect(balanceRowsOf({ ...withDeposits([...DEALS.balance_deals, LATER]), inScope: (day) => day === '2026-10-07' }).rows).toEqual([])
  })
})
