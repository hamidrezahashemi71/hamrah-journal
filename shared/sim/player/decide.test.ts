import { describe, expect, it } from 'vitest'

import { survivalCapOf } from '../../live-guard/sizing-status.ts'
import { plannedRrHundredths, riskForVolumeMinor, type InstrumentSpec } from '../../risk.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../schemas/guard-settings.ts'
import type { Sp2lHit } from '../../sp2l/detect.ts'
import { decide, type PlayerRules, type TwinDay } from './decide.ts'

/**
 * **What the mechanical player takes, and at what size** (SIM-4, the owner's rulings R3, R5, R6): his SIM account's own
 * rules, on the twin's own money. Gold at three decimals, as his October file prices it.
 */
const GOLD: InstrumentSpec = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
/** His first October hit (10-05 10:51 LONG): E1 4161.815, SL 4155.245 (rounded outward), TP 2R. */
const HIT: Sp2lHit = { signal_time: 1_000_000, key_time: 1_000_060, side: 'LONG', e1_scaled: 4_161_815, sl_scaled: 4_155_245, tp_scaled: 4_174_955, atr_scaled: 3_120 }
const RULES: PlayerRules = { on: true, riskPctBp: 100, rrMinHundredths: null, dailyLossMaxBp: 200, settings: DEFAULT_GUARD_SETTINGS }
const TWIN: TwinDay = { open: 0, dayStartMinor: 1_000_000, dayNetMinor: 0, tradesToday: 0 }

describe('a hit taken', () => {
  it('is sized at his risk % of the twin\'s day-opening balance, floored to the lot step — an E1 limit, six bars to fill', () => {
    // 1 % of 10,000.00 = 100.00; 6.570 a lot is 657.00, so 0.15 lot (985.50 — never above the budget).
    expect(decide(HIT, RULES, TWIN, GOLD)).toEqual({ take: true, lots_hundredths: 15, risk_minor: 9855, setup: 1_000_120, expiry: 1_000_480 })
    expect(riskForVolumeMinor({ instrument: GOLD, entryScaled: HIT.e1_scaled, stopScaled: HIT.sl_scaled, volumeLotsHundredths: 15 })).toBe(9855)
  })

  it('is capped by R32\'s survival room when R32 is on', () => {
    const settings = { ...DEFAULT_GUARD_SETTINGS, prop_total_dd_max_bp: 1000, strategy_max_dd_r_hundredths: 1500, survival_safety_hundredths: 200 }
    const cap = survivalCapOf(settings, TWIN.dayStartMinor)
    if (cap === null) throw new Error('R32 is on in these settings')
    const room = cap.room_minor
    expect(room).toBeLessThan(10_000)
    const taken = decide(HIT, { ...RULES, settings }, TWIN, GOLD)
    expect(taken.take && taken.risk_minor <= room && taken.lots_hundredths < 15).toBe(true)
  })

  it('judges his minimum R:R on SP2L\'s own 2R, never on the rounded ticks — a 2R hit that reads 1.99 is taken at 2.00', () => {
    const tight: Sp2lHit = { ...HIT, e1_scaled: 4_150_000, sl_scaled: 4_149_900, tp_scaled: 4_150_199 } // exact risk 99.6 ticks
    expect(plannedRrHundredths(tight.e1_scaled, tight.sl_scaled, tight.tp_scaled)).toBe(199)
    expect(decide(tight, { ...RULES, rrMinHundredths: 200 }, TWIN, GOLD)).toMatchObject({ take: true })
    expect(decide(tight, { ...RULES, rrMinHundredths: 201 }, TWIN, GOLD)).toEqual({ take: false, reason: 'RR_BELOW_MIN' })
  })
})

describe('a hit skipped, and why — the first rule that says no', () => {
  it.each<[string, Partial<PlayerRules>, Partial<TwinDay>, string]>([
    ['switched off — recorded, so a later switch-on never back-fills it', { on: false, riskPctBp: null }, { open: 1 }, 'OFF'],
    ['no risk % on his account: nothing is guessed in its place', { riskPctBp: null }, { open: 1 }, 'NO_RISK_PCT'],
    ['a position or an order still open: it never pyramids', {}, { open: 1, dayNetMinor: -50_000 }, 'HOLDING'],
    ['his daily loss limit reached on the twin\'s day: 2.00 % of 10,000.00', {}, { dayNetMinor: -20_000 }, 'DAY_CAP'],
    ['his trades-per-day limit reached', { settings: { ...DEFAULT_GUARD_SETTINGS, max_trades_per_day: 2 } }, { tradesToday: 2 }, 'MAX_TRADES'],
    ['a budget below the minimum lot', { riskPctBp: 1 }, {}, 'BELOW_MIN_LOT'],
  ])('%s', (_name, rules, twin, reason) => {
    expect(decide(HIT, { ...RULES, ...rules }, { ...TWIN, ...twin }, GOLD)).toEqual({ take: false, reason })
  })

  it('stops the day at his limit as his R1 judges it — on the percentage as printed (the daily-cap stop)', () => {
    expect(decide(HIT, RULES, { ...TWIN, dayNetMinor: -19_949 }, GOLD)).toMatchObject({ take: true }) // 1.99 %
    expect(decide(HIT, RULES, { ...TWIN, dayNetMinor: -19_950 }, GOLD)).toEqual({ take: false, reason: 'DAY_CAP' }) // prints 2.00 %
    expect(decide(HIT, { ...RULES, dailyLossMaxBp: null }, { ...TWIN, dayNetMinor: -500_000 }, GOLD)).toMatchObject({ take: true })
  })
})
