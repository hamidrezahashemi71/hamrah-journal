import { describe, expect, it } from 'vitest'

import { DEALS } from '../../server/test-support/deals-snapshot.ts'
import { brokerStampIso } from '../broker-clock.ts'
import type { BalanceDeal } from '../schemas/deal.ts'
import { openingDeposits, type OpeningDepositsInput } from './opening-deposits.ts'

/**
 * **The exact-sum rule** (owner's ruling, 23B-2) against his own 53196379: ten deposits of 1,000.00 on 10-06 between
 * 09:08:11 and 09:11:27 broker time, his first trade at 11:35:33, an initial balance of 10,000.00.
 */

const HIS = DEALS.balance_deals
const FIRST_TRADE = 1_791_286_533
/** Local day by broker day — the clock is not what these cases are about. */
const brokerDay = (stamp: number): string => brokerStampIso(stamp).slice(0, 10)

function input(overrides: Partial<OpeningDepositsInput> = {}): OpeningDepositsInput {
  return {
    balanceDeals: HIS, deals: DEALS.deals, openedOn: '2026-10-06', initialBalanceMinor: 1_000_000, dayOf: brokerDay, readsTheOpening: true, ...overrides,
  }
}
const row = (ticket: string, broker_time_unix: number, amount_minor: number): BalanceDeal => ({ ticket, broker_time_unix, amount_minor })
const tickets = (rows: readonly BalanceDeal[]) => rows.map((one) => one.ticket)

describe('the deposits his initial balance already holds', () => {
  it('covers his ten opening deposits: they sum to his initial balance exactly, before his first trade', () => {
    const { covered, uncovered } = openingDeposits(input())
    expect([covered.length, uncovered]).toEqual([10, []])
  })

  it.each<[string, Partial<OpeningDepositsInput>, number]>([
    ['nine of them', { balanceDeals: HIS.slice(0, 9) }, 9],
    ['an initial balance a cent above them', { initialBalanceMinor: 1_000_001 }, 10],
    ['an initial balance a cent below them', { initialBalanceMinor: 999_999 }, 10],
  ])('covers none when they do not add up to the cent — %s', (_label, overrides, named) => {
    const { covered, uncovered } = openingDeposits(input(overrides))
    expect(covered).toEqual([])
    expect(uncovered.length).toBe(named)
  })

  it('never absorbs a deposit or a withdrawal after the first trade, even when the total would still add up', () => {
    const later = [row('DEAL:1', FIRST_TRADE + 60, 50_000), row('DEAL:2', FIRST_TRADE + 120, -50_000)]
    const { covered, uncovered } = openingDeposits(input({ balanceDeals: [...HIS, ...later] }))
    expect([covered.length, tickets(uncovered)]).toEqual([10, ['DEAL:1', 'DEAL:2']])
  })

  it('counts a withdrawal before the first trade with its sign', () => {
    const opening = [row('DEAL:1', FIRST_TRADE - 600, 1_100_000), row('DEAL:2', FIRST_TRADE - 300, -100_000)]
    expect(tickets(openingDeposits(input({ balanceDeals: opening })).covered)).toEqual(['DEAL:1', 'DEAL:2'])
  })

  it('covers every row before the day the account opened, whatever it sums to', () => {
    const { covered, uncovered } = openingDeposits(input({ openedOn: '2026-10-07', initialBalanceMinor: 1 }))
    expect([covered.length, uncovered]).toEqual([10, []])
  })

  it('without a measured clock, judges every row by the opening sum alone — it can cover less, never more', () => {
    const { covered, uncovered } = openingDeposits(input({ openedOn: '2026-10-07', initialBalanceMinor: 1, dayOf: null }))
    expect([covered, uncovered.length]).toEqual([[], 10])
  })

  it('covers nothing on an account with no balance rows', () => {
    expect(openingDeposits(input({ balanceDeals: [] }))).toEqual({ covered: [], uncovered: [], unmatchedOpening: [], openingSumMinor: 0 })
  })
})

describe('what a sync makes of the rows the initial balance does not hold (23B-4)', () => {
  it('names the opening rows that do not add up, and what they add up to — a sync offers them unticked', () => {
    const { unmatchedOpening, openingSumMinor } = openingDeposits(input({ initialBalanceMinor: 999_999 }))
    expect([unmatchedOpening.length, openingSumMinor]).toEqual([10, 1_000_000])
  })

  it('names none when the opening rows add up exactly, and none after the first trade', () => {
    const later = [row('DEAL:1', FIRST_TRADE + 60, 50_000)]
    const { unmatchedOpening, uncovered } = openingDeposits(input({ balanceDeals: [...HIS, ...later] }))
    expect([unmatchedOpening, tickets(uncovered)]).toEqual([[], ['DEAL:1']])
  })

  /**
   * The day sync of a quiet day far from the opening reads three days and may hold no trade before a deposit. Judged as
   * opening money it would be covered when it happens to equal the initial balance, and offered unticked when not —
   * both wrong. A read that cannot see the opening judges every row as an ordinary one.
   */
  it('judges no row as opening money when the read does not reach the day the account opened', () => {
    const quiet = [row('DEAL:7', FIRST_TRADE + 5 * 86_400, 1_000_000)]
    const { covered, uncovered, unmatchedOpening } = openingDeposits(input({ balanceDeals: quiet, deals: [], readsTheOpening: false }))
    expect([covered, tickets(uncovered), unmatchedOpening]).toEqual([[], ['DEAL:7'], []])
  })
})
