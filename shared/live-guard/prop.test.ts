import { describe, expect, it } from 'vitest'

import { dayBudget } from './budget.ts'
import { dayFigures } from './day-figures.ts'
import { bpText, floatingTenths, openRiskRoomMinor, propFigures, propLevel, tenthsOfPercentUp, tenthsText } from './prop.ts'
import { facts } from './test-facts.ts'

/**
 * **The prop limits' figures** (PROP-1, D-645): the levels in integers, the hysteresis's four edges, and the strip's
 * percentages — rounded against him, never in his favour.
 */
describe('propLevel — integer thresholds, and the way back down', () => {
  const LIMIT = 20_000
  it.each([
    [15_980, 'ok', 'ok'], [16_000, 'ok', 'warn'], [19_980, 'ok', 'warn'], [20_000, 'ok', 'breach'],
    // Out of a breach only below 95 %; back to normal only below 75 %.
    [19_000, 'breach', 'breach'], [18_999, 'breach', 'warn'], [15_000, 'warn', 'warn'], [14_999, 'warn', 'ok'],
    [15_000, 'breach', 'warn'], [14_999, 'breach', 'ok'],
  ] as const)('%i after %s is %s', (figure, previous, expected) => {
    expect(propLevel(figure, LIMIT, previous)).toBe(expected)
  })

  it('calls nothing at stake normal, even against a limit of nothing', () => {
    expect(propLevel(0, 0, 'breach')).toBe('ok')
    expect(propLevel(1, 0, 'ok')).toBe('breach')
  })
})

describe('propFigures', () => {
  const seen = (settings: Parameters<typeof facts>[0]) => {
    const input = facts(settings)
    const figures = dayFigures(input)
    return propFigures(input, figures, dayBudget(input, figures))
  }

  it('is off where the settings are off, and of the day’s start balance by default', () => {
    expect(seen({})).toMatchObject({ basis: 'balance_sod', basis_minor: 1_000_000, open_risk: null, floating: null })
  })

  it('never halves a limit for a drawdown — they are the firm’s figures', () => {
    const prop = seen({ settings: { prop_open_risk_max_bp: 200, drawdown_max_bp: 100 }, history: { pnl_minor: -50_000, peak_pnl_minor: 0 }, floating_minor: -10_000 })
    expect(prop?.open_risk?.limit_minor).toBe(20_000)
  })

  it('leaves a room under the open-risk limit, and none when the risk is not known', () => {
    expect(openRiskRoomMinor(seen({ settings: { prop_open_risk_max_bp: 200 } }))).toBe(20_000)
    expect(openRiskRoomMinor(seen({}))).toBeNull()
  })

  it('is not computed when today’s deals were not read', () => {
    expect(seen({ today: 'unread', settings: { prop_open_risk_max_bp: 200 } })).toBeNull()
  })
})

describe('the strip’s percentages', () => {
  it('rounds a risk up to the next tenth, never down', () => {
    expect(tenthsOfPercentUp(12_000, 1_000_000)).toBe(12)
    expect(tenthsOfPercentUp(12_001, 1_000_000)).toBe(13)
    expect(tenthsOfPercentUp(1, 0)).toBeNull()
  })

  it('signs the floating P/L: a loss rounded up in size, a profit down', () => {
    expect(floatingTenths(-4_001, 1_000_000)).toBe(-5)
    expect(floatingTenths(3_999, 1_000_000)).toBe(3)
    expect(floatingTenths(0, 1_000_000)).toBe(0)
  })

  it('writes tenths with one decimal and limits as he typed them', () => {
    expect([12, 4, 0, -5, 200].map(tenthsText)).toEqual(['1.2', '0.4', '0.0', '0.5', '20.0'])
    expect([200, 150, 125, 5, 10_000].map(bpText)).toEqual(['2', '1.5', '1.25', '0.05', '100'])
  })
})
