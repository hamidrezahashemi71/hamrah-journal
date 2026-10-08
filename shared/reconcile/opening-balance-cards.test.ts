import { describe, expect, it } from 'vitest'

import { makeCardOfKind, makeTradeCard } from '../../server/test-support/fixtures.ts'
import { CARD_KINDS } from '../card-kinds/index.ts'
import type { Card } from '../schemas/card.ts'
import { openingBalanceCards, openingBalanceWarning } from './opening-balance-cards.ts'

/**
 * **D-357 (1), the owner's ruling (23B-5, D-361):** an account whose `#balance` cards precede its first trade, and whose
 * initial balance he edits — the warning names those cards and their sum beside the new figure, and says so plainly
 * when the two become equal, because the exact-sum rule would then count that money twice.
 */
const ACCOUNT = 'acct'
const deposit = (id: string, at: string, amount_minor: number, overrides: Partial<Card> = {}): Card =>
  makeCardOfKind(ACCOUNT, CARD_KINDS.BALANCE, {
    id, occurred_at: at, amount_minor, mt5_ticket: `DEAL:${String(400_000_000 + amount_minor)}`, mt5_broker_time: '2026-10-06T09:00:00', ...overrides,
  })
const trade = makeTradeCard(ACCOUNT, { id: 'first-trade', occurred_at: '2026-10-06T12:05:33+03:30' })

describe('the #balance cards before the first trade', () => {
  it('are the deposits stamped before his first trade, oldest first — not those after it', () => {
    const early = deposit('early', '2026-10-06T09:38:11+03:30', 50_000)
    const earlier = deposit('earlier', '2026-10-06T09:30:00+03:30', 25_000)
    const after = deposit('after', '2026-10-06T16:31:40+03:30', 50_000)
    expect(openingBalanceCards([after, trade, early, earlier]).map((card) => card.id)).toEqual(['earlier', 'early'])
  })

  it('are every deposit while no trade is written yet, and none that is deleted', () => {
    const live = deposit('live', '2026-10-06T09:38:11+03:30', 50_000)
    const gone = deposit('gone', '2026-10-06T09:39:00+03:30', 10_000, { deleted_at: '2026-10-07T09:00:00+03:30' })
    expect(openingBalanceCards([live, gone]).map((card) => card.id)).toEqual(['live'])
  })
})

describe('the warning before the initial balance is saved', () => {
  const opening = [deposit('a', '2026-10-06T09:30:00+03:30', 25_000), deposit('b', '2026-10-06T09:38:11+03:30', -5_000)]

  it('names the cards and their signed sum beside the new figure', () => {
    expect(openingBalanceWarning(opening, 1_000_000, 1_000_500)).toEqual({ cards: opening, sum_minor: 20_000, new_initial_minor: 1_000_500, counted_twice: false })
  })

  it('says the money would be counted twice when the new initial balance is exactly their sum', () => {
    expect(openingBalanceWarning(opening, 1_000_000, 20_000)?.counted_twice).toBe(true)
  })

  it('says nothing when the initial balance is unchanged, or no #balance card precedes the first trade', () => {
    expect(openingBalanceWarning(opening, 1_000_000, 1_000_000)).toBeNull()
    expect(openingBalanceWarning([], 1_000_000, 20_000)).toBeNull()
  })
})
