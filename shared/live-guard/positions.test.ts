import { describe, expect, it } from 'vitest'

import { evaluate } from './evaluate.ts'
import { liveRiskMinor } from './r4-position-risk.ts'
import { facts, firedFrom, GOLD, NOON, position } from './test-facts.ts'

/**
 * **R3 and R4 — what is open right now** (5L-A, spec §3 L-A). Worked by hand against `test-facts.ts`' account:
 * per-trade risk 1% of 10,000.00 = 100.00; XAUUSD is 100.00 per 1.00 of price per lot.
 *
 *   0.15 lot, stop 12.70 away   1270 × 15 × 10000 / (100 × 100) = 19,050 minor = 190.50   ← his 2026-10-06 trade, 1.9%
 *   0.05 lot, stop 10.00 away   1000 ×  5 × 10000 / 10000       =  5,000 minor =  50.00
 *
 * Red-proofs, each against this file alone: R3 firing at `>` instead of `>=`; R3 emitting every past repeat; a stop
 * beyond the entry counted as negative risk; a pyramid judged leg by leg; R4 not halved under R8; an unknown symbol
 * priced as gold — each turned a case below red.
 */
const alertsOf = (rule: string, seen: ReturnType<typeof facts>, fired = firedFrom([])) =>
  evaluate(seen, fired).alerts.filter((alert) => alert.rule === rule)

describe('R3 — an open position with no stop', () => {
  const stopless = (secondsOpen: number) => position({ ticket: 'POSITION:386788801', stop_scaled: null, opened_broker_time_unix: NOON - secondsOpen })

  it('is silent at 59 s and fires level 2 at 60 s', () => {
    expect(alertsOf('R3', facts({ positions: [stopless(59)] }))).toEqual([])
    expect(alertsOf('R3', facts({ positions: [stopless(60)] }))).toEqual([{
      rule: 'R3', level: 2, subject: 'POSITION:386788801', step: 0,
      measured: { symbol: 'XAUUSD', volume_lots_hundredths: 5, seconds_without_stop: 60 },
    }])
  })

  it('does not repeat within the minute, and repeats at 120 s', () => {
    const first = firedFrom(alertsOf('R3', facts({ positions: [stopless(60)] })))
    expect(alertsOf('R3', facts({ positions: [stopless(119)] }), first)).toEqual([])
    expect(alertsOf('R3', facts({ positions: [stopless(120)] }), first)).toMatchObject([{ step: 1, measured: { seconds_without_stop: 120 } }])
  })

  it('stops as soon as a stop is set', () => {
    expect(alertsOf('R3', facts({ positions: [position({ opened_broker_time_unix: NOON - 600 })] }))).toEqual([])
  })

  /** A journal started ten minutes into a stopless trade: one alert, the current repeat — not ten. */
  it('says so once when the journal starts late: the current repeat only', () => {
    expect(alertsOf('R3', facts({ positions: [stopless(600)] })).map((alert) => alert.step)).toEqual([9])
  })

  it('needs neither today’s deals nor the history, and is off when he switches it off', () => {
    const blind = evaluate(facts({ positions: [stopless(60)], today: 'unread', history: null }), [])
    expect(blind.alerts.map((alert) => alert.rule)).toEqual(['R3'])
    expect(blind.unavailable).not.toContain('R3')
    expect(alertsOf('R3', facts({ positions: [stopless(600)], settings: { no_stop_seconds: null } }))).toEqual([])
  })
})

describe('what a position risks now', () => {
  it('is its stop distance × volume × value, for a long and for a short', () => {
    expect(liveRiskMinor(position({ volume_lots_hundredths: 15, entry_scaled: 416_073, stop_scaled: 414_803 }), GOLD)).toBe(19_050)
    expect(liveRiskMinor(position({ direction: 'SHORT', entry_scaled: 415_000, stop_scaled: 416_000 }), GOLD)).toBe(5_000)
  })

  it('is nothing — never less — for a stop at the entry or beyond it', () => {
    expect(liveRiskMinor(position({ stop_scaled: 415_000 }), GOLD)).toBe(0)
    expect(liveRiskMinor(position({ stop_scaled: 415_500 }), GOLD)).toBe(0)
    expect(liveRiskMinor(position({ direction: 'SHORT', stop_scaled: 414_000 }), GOLD)).toBe(0)
  })

  it('is not computed without a stop', () => {
    expect(liveRiskMinor(position({ stop_scaled: null }), GOLD)).toBeNull()
  })
})

describe('R4 — the risk open on a symbol against the per-trade risk', () => {
  it('fires level 2 for his 0.15 lot with a 12.70 stop: 190.50 against 100.00', () => {
    const big = position({ ticket: 'POSITION:385816903', volume_lots_hundredths: 15, entry_scaled: 416_073, stop_scaled: 414_803 })
    expect(alertsOf('R4', facts({ positions: [big] }))).toEqual([{
      rule: 'R4', level: 2, subject: '385816903', step: 0,
      measured: { symbol: 'XAUUSD', direction: 'LONG', positions: 1, risk_minor: 19_050, limit_minor: 10_000, halved_by_drawdown: 0 },
    }])
  })

  it('is silent at exactly the limit: 0.10 lot with a 10.00 stop is 100.00', () => {
    expect(alertsOf('R4', facts({ positions: [position({ volume_lots_hundredths: 10 })] }))).toEqual([])
  })

  /** Two legs of one pyramid: 50.00 to its own stop, and 0.05 lot with a 12.00 stop = 60.00. Neither alone is over. */
  it('sums a pyramid’s legs, each to its own stop: 50.00 + 60.00 is over 100.00', () => {
    const legs = [
      position({ ticket: 'POSITION:386000002' }),
      position({ ticket: 'POSITION:386000001', entry_scaled: 416_000, stop_scaled: 414_800 }),
    ]
    expect(alertsOf('R4', facts({ positions: legs }))).toMatchObject([
      { subject: '386000001+386000002', measured: { positions: 2, risk_minor: 11_000 } },
    ])
  })

  it('counts a leg moved to break-even as nothing, so the pyramid is back inside', () => {
    const legs = [position({ stop_scaled: 415_000 }), position({ entry_scaled: 416_000, stop_scaled: 414_800 })]
    expect(alertsOf('R4', facts({ positions: legs }))).toEqual([])
  })

  /** Leg 1's stop is 5.00 in profit. Were that −25.00 of risk, 108.00 − 25.00 would pass; it is 0, and 108.00 does not. */
  it('does not let a locked profit pay for another leg’s risk', () => {
    const legs = [
      position({ stop_scaled: 415_500 }),
      position({ entry_scaled: 416_000, stop_scaled: 414_800, volume_lots_hundredths: 9 }),
    ]
    expect(alertsOf('R4', facts({ positions: legs }))).toMatchObject([{ measured: { risk_minor: 10_800 } }])
  })

  it('judges a long and a short of one symbol apart', () => {
    const hedge = [position(), position({ direction: 'SHORT', entry_scaled: 415_000, stop_scaled: 416_200 })]
    expect(alertsOf('R4', facts({ positions: hedge }))).toEqual([])
  })

  it('does not alert the same legs twice, and alerts again when a leg is added', () => {
    const big = position({ ticket: 'POSITION:386000010', volume_lots_hundredths: 15 })
    const first = firedFrom(alertsOf('R4', facts({ positions: [big] })))
    expect(alertsOf('R4', facts({ positions: [big] }), first)).toEqual([])
    expect(alertsOf('R4', facts({ positions: [big, position({ ticket: 'POSITION:386000011' })] }), first)).toMatchObject([
      { subject: '386000010+386000011' },
    ])
  })

  /** A partial close: 0.15 lot cut to 0.05 leaves 12.70 × 0.05 = 63.50 open. */
  it('reads the volume still open after a partial close', () => {
    const cut = position({ volume_lots_hundredths: 5, entry_scaled: 416_073, stop_scaled: 414_803 })
    expect(alertsOf('R4', facts({ positions: [cut] }))).toEqual([])
  })

  it('leaves a stopless position to R3, and still sums the rest', () => {
    const legs = [position({ stop_scaled: null, volume_lots_hundredths: 50 }), position()]
    expect(alertsOf('R4', facts({ positions: legs }))).toEqual([])
  })

  it('never guesses a symbol the journal has no instrument for, and names it', () => {
    const index = position({ symbol: 'US500', volume_lots_hundredths: 500 })
    const seen = evaluate(facts({ positions: [index] }), [])
    expect(seen.alerts).toEqual([])
    expect(seen.unpriced).toEqual(['US500'])
  })

  it('never prices a position whose price scale differs from the journal’s instrument', () => {
    const odd = position({ price_scale: 1000, volume_lots_hundredths: 500 })
    expect(evaluate(facts({ positions: [odd] }), [])).toMatchObject({ alerts: [], unpriced: ['XAUUSD'] })
  })

  /**
   * R8 active: the closed P/L peaked at +500.00 and stands at +200.00, so the peak balance is
   * 10,000.00 − 200.00 + 500.00 = 10,300.00. The equity is 9,950.00: a drawdown of 350.00 against 3% = 309.00.
   * The per-trade limit halves from 100.00 to 50.00, and a 0.05 lot with a 12.70 stop — 63.50 — is now over it.
   */
  it('halves the limit while R8 is active', () => {
    const leg = position({ entry_scaled: 416_073, stop_scaled: 414_803 })
    const calm = facts({ positions: [leg], history: { pnl_minor: 20_000, peak_pnl_minor: 20_000 } })
    const drawn = facts({ positions: [leg], history: { pnl_minor: 20_000, peak_pnl_minor: 50_000 }, floating_minor: -5_000 })
    expect(alertsOf('R4', calm)).toEqual([])
    expect(alertsOf('R4', drawn)).toMatchObject([{ measured: { risk_minor: 6_350, limit_minor: 5_000, halved_by_drawdown: 1 } }])
  })

  it('is off with no per-trade limit on the account, and unavailable when today’s deals were not read', () => {
    const big = position({ volume_lots_hundredths: 15 })
    expect(alertsOf('R4', facts({ positions: [big], limits: { risk_pct_max_bp: null } }))).toEqual([])
    expect(evaluate(facts({ positions: [big], today: 'unread' }), []).unavailable).toContain('R4')
  })
})
