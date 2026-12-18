import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { symbolToOpen } from './fastSeed.ts'

/**
 * **The symbol «پلن سریع» opens on** (FAST-PLAN-1, D-1213): the last one a card of the day names, else the account's only one, else
 * none — the journal never picks between two (D-273, D-305).
 *
 * Red-proofs, this file alone: the account's first instrument taken when there are two; a symbol this account does not define.
 */
const ACCOUNT = '00000000-0000-4000-8000-000000000002'
const instrument = (symbol: string): Instrument => ({
  account_id: ACCOUNT, symbol, price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1, value_source: 'DEFAULT', confirmed_login: null,
} as unknown as Instrument)
const card = (symbol: string | null, created_at: string): Pick<Card, 'symbol' | 'created_at'> => ({ symbol, created_at })
const TWO = [instrument('US30'), instrument('XAUUSD')]

describe('the symbol the slides open on', () => {
  it('is the newest card’s that names one, by when it was made — in whatever order the day lists them', () => {
    const day = [card('US30', '2026-12-18T09:00:00.000Z'), card('XAUUSD', '2026-12-18T10:00:00.000Z'), card(null, '2026-12-18T11:00:00.000Z')]
    expect(symbolToOpen(day, TWO)).toBe('XAUUSD')
    expect(symbolToOpen([...day].reverse(), TWO)).toBe('XAUUSD')
    expect(symbolToOpen([card('XAUUSD', '2026-12-18T12:30:00.000+03:30'), card('US30', '2026-12-18T09:30:00.000Z')], TWO)).toBe('US30')
  })

  it('is never a symbol this account does not define', () => {
    expect(symbolToOpen([card('EURUSD', '2026-12-18T10:00:00.000Z'), card('US30', '2026-12-18T09:00:00.000Z')], TWO)).toBe('US30')
  })

  it('is the account’s only one with no card to go by — and none between two, or with none', () => {
    expect(symbolToOpen([], [instrument('XAUUSD')])).toBe('XAUUSD')
    expect(symbolToOpen([], TWO)).toBeNull()
    expect(symbolToOpen([], [])).toBeNull()
  })
})
