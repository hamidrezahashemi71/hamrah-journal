import { describe, expect, it } from 'vitest'

import { riskBudgetMinor } from '../risk.ts'
import { dayFigures } from './day-figures.ts'
import { evaluate } from './evaluate.ts'
import { sizingStatusOf } from './sizing-status.ts'
import type { GuardInstrument } from './symbol-frame.ts'
import { anyDayCap, symbolDays, symbolRealizedMinor, symbolRoomMinor } from './symbol-day.ts'
import { deal, facts, GOLD, position } from './test-facts.ts'

/**
 * **A symbol's broker day against his cap for it** (RISK-FRAME-1, D-1207; the plan's §1.3, §2.4). The account is
 * `test-facts.ts`' 10,000.00 at the day's start; the caps and the instruments are test numbers, not his (C14).
 *
 * XAUUSD's day sums to the plan's §1.3 check figure, −113.20 (12-15 at 13:27:27, where the cards and R1's `realized_minor`
 * agreed); how it splits into deals is this test's own. Beside it a US500 win, which is not XAUUSD's.
 *
 * Red-proofs, against this file alone: summing every deal of the day, not the symbol's; the panel's status without the
 * symbol's day.
 */
const US500: GuardInstrument = { price_scale: 100, value_per_unit_minor: 100, lot_step: 1, min_lot: 1, risk_per_trade_bp: null, day_loss_max_bp: null }
const capped = (bp: number | null, us500: number | null = null) =>
  new Map([['XAUUSD', { ...GOLD, day_loss_max_bp: bp }], ['US500', { ...US500, day_loss_max_bp: us500 }]])

const goldDay = () => [
  deal({ entry: 'IN', position_id: 11, commission_minor: -160 }),
  deal({ entry: 'OUT', position_id: 11, profit_minor: -11_000, commission_minor: -160 }),
]
const usWin = () => [
  deal({ entry: 'IN', position_id: 21, symbol: 'US500', commission_minor: -50 }),
  deal({ entry: 'OUT', position_id: 21, symbol: 'US500', profit_minor: 20_000, commission_minor: -50 }),
]
const daysOf = (seen: ReturnType<typeof facts>) => symbolDays(seen, dayFigures(seen))

describe('the realized day of a symbol', () => {
  it('is its own deals alone: another symbol’s and a balance row’s never count', () => {
    const seen = facts({ deals: [...goldDay(), ...usWin()], deposits_minor: 50_000, instruments: capped(100, 200) })
    expect(symbolRealizedMinor(seen.today?.deals ?? [], 'XAUUSD')).toBe(-11_320)
    expect(daysOf(seen)).toEqual([
      { symbol: 'XAUUSD', cap_bp: 100, cap_minor: 10_000, realized_minor: -11_320, loss_minor: 11_320, open_risk_minor: 0 },
      { symbol: 'US500', cap_bp: 200, cap_minor: 20_000, realized_minor: 19_900, loss_minor: 0, open_risk_minor: 0 },
    ])
  })

  it('is only a capped symbol’s — one with no cap is judged by R1 and R9 alone', () => {
    const seen = facts({ deals: [...goldDay(), ...usWin()], instruments: capped(null, 200) })
    expect(daysOf(seen)?.map((day) => day.symbol)).toEqual(['US500'])
    expect(anyDayCap(capped(null))).toBe(false)
    expect(anyDayCap(capped(null, 200))).toBe(true)
  })

  it('has its cap of the day’s start balance, rounded as R1’s limit is, and never halved', () => {
    const seen = facts({ sod_minor: 1_234_567, instruments: capped(75), history: { pnl_minor: -900_000, peak_pnl_minor: 0 }, settings: { drawdown_max_bp: 100 } })
    expect(daysOf(seen)?.[0]?.cap_minor).toBe(riskBudgetMinor(75, 1_234_567))
  })

  it('says nothing when today’s deals were not read', () => {
    const seen = facts({ today: 'unread', instruments: capped(100) })
    expect(daysOf(seen)).toBeNull()
  })
})

describe('the open risk on a symbol', () => {
  const opening = deal({ entry: 'IN', position_id: 31, commission_minor: -35 })
  const open = position({ ticket: 'POSITION:31' })

  it('is its own legs to their stops with the exit cost — another symbol’s position is not in it', () => {
    const other = position({ symbol: 'US500', ticket: 'POSITION:41', entry_scaled: 600_000, stop_scaled: 599_000 })
    const seen = facts({ deals: [opening, deal({ entry: 'IN', position_id: 41, symbol: 'US500' })], positions: [open, other], instruments: capped(100) })
    const [gold] = daysOf(seen) ?? []
    expect(gold?.open_risk_minor).toBe(5_000 + 35)
    expect(gold === undefined ? null : symbolRoomMinor(gold)).toBe(10_000 - 35 - 5_035)
  })

  it('is not known when one of its legs is not — and its room is not either', () => {
    const stopless = position({ ticket: 'POSITION:32', stop_scaled: null })
    const seen = facts({ deals: [opening, deal({ entry: 'IN', position_id: 32 })], positions: [open, stopless], instruments: capped(100) })
    const [gold] = daysOf(seen) ?? []
    expect(gold?.open_risk_minor).toBeNull()
    expect(gold === undefined ? 'none' : symbolRoomMinor(gold)).toBeNull()
  })
})

describe('the panel’s status', () => {
  it('carries each capped symbol’s day beside its per-trade figure, and none for a symbol without a cap', () => {
    const opening = deal({ entry: 'IN', position_id: 31, commission_minor: -35 })
    const seen = facts({ deals: [...goldDay(), opening], positions: [position({ ticket: 'POSITION:31' })], instruments: capped(100) })
    expect(sizingStatusOf(seen, evaluate(seen, []), false, null, [])?.symbols).toEqual([
      { symbol: 'XAUUSD', per_trade_minor: 10_000, day_cap_minor: 10_000, day_loss_minor: 11_355, open_risk_minor: 5_035 },
      { symbol: 'US500', per_trade_minor: 10_000, day_cap_minor: null, day_loss_minor: null, open_risk_minor: null },
    ])
  })
})
