import { describe, expect, it } from 'vitest'

import { evaluate } from '../live-guard/evaluate.ts'
import { deal, facts, NOON, position } from '../live-guard/test-facts.ts'
import { frozenState, surviveFacts, tomorrowAnswer, type SurviveFacts } from './tomorrow.ts'

/**
 * **«فردا معامله می‌کنم؟»** (SURVIVE-1 §1, D-778) — judged through the real evaluator on `test-facts.ts`' account:
 *
 *   balance at day start 10,000.00       his own daily loss 2 % → 200.00 (level 2 at 75 % = 150.00)
 *   prop daily 5 % → 500.00, total 12 % of the initial 10,000.00 → 1,200.00 (level 2 at 60 %: 300.00 and 720.00)
 *   XAUUSD 100.00 per 1.00 of price per lot: a stop 10.00 below risks 10 × lots × 100 (0.05 lot → 50.00)
 *
 * Red-proofs, each against this file alone: the R1 level 2 read at 60 % instead of its own 75 %; `unknown` checked
 * before a certain breach; the extra leg left out of the worst case; a stop past the entry counted as risk; the last
 * chance read from the worst case instead of the total's present use — each turned a case below red.
 */
let ticket = 1
/** An open long of `lots` hundredths with its stop `below` price units under the entry, and the deal that opened it. */
function leg(lots: number, below: number | null = 1_000) {
  ticket += 1
  return {
    position: position({ ticket: `POSITION:${String(ticket)}`, volume_lots_hundredths: lots, stop_scaled: below === null ? null : 415_000 - below }),
    opening: deal({ entry: 'IN', position_id: ticket, volume_lots_hundredths: lots }),
  }
}

type Over = Parameters<typeof facts>[0]
function surviveOf(legs: readonly ReturnType<typeof leg>[], over: Over = {}): SurviveFacts {
  const seen = facts({ ...over, positions: legs.map((one) => one.position), deals: [...legs.map((one) => one.opening), ...(over.deals ?? [])] })
  const answer = evaluate(seen, []).survive
  if (answer === null) throw new Error('nothing to judge')
  return answer
}
const answerOf = (legs: readonly ReturnType<typeof leg>[], over: Over = {}, extra = 0) => tomorrowAnswer(surviveOf(legs, over), extra)
const CEILINGS = { prop_daily_dd_max_bp: 500, prop_total_dd_max_bp: 1_200 }
const PROP_ONLY: Over = { limits: { daily_loss_max_bp: null }, settings: CEILINGS }

describe('the worst case against his own daily limit (R1)', () => {
  it.each([
    ['no position', [], { state: 'yes' }],
    ['one position risking 50.00 (25 %)', [leg(5)], { state: 'yes' }],
    ['two positions risking 150.00 together (75 %)', [leg(5), leg(10)], { state: 'at_risk', limit: 'own-daily', pct_tenths: 750 }],
    ['two positions risking 200.00 together (100 %)', [leg(10), leg(10)], { state: 'no', limit: 'own-daily' }],
  ])('%s', (_label, legs, expected) => {
    expect(answerOf(legs)).toEqual(expected)
  })

  it('counts a stop at the entry — or past it, profit locked — as nothing at risk', () => {
    expect(answerOf([leg(100, -500)])).toEqual({ state: 'yes' })
    expect(surviveOf([leg(100, 0)]).limits).toEqual([{ limit: 'own-daily', limit_minor: 20_000, worst_minor: 0, floor_minor: 0, l2_pct: 75 }])
    expect(answerOf([leg(100, 0)])).toEqual({ state: 'yes' })
  })

  it('adds the realized loss of the day to the open risk', () => {
    const lost = deal({ entry: 'OUT', profit_minor: -10_000, broker_time_unix: NOON - 1_800 })
    expect(answerOf([leg(5)], { deals: [lost] })).toEqual({ state: 'at_risk', limit: 'own-daily', pct_tenths: 750 })
  })
})

describe('a position with no stop', () => {
  it('has no worst case: «نامشخص», never a smaller number', () => {
    expect(answerOf([leg(5), leg(5, null)])).toEqual({ state: 'unknown', why: 'no-stop' })
  })

  it('still says «نه» when the realized loss alone has breached', () => {
    const lost = deal({ entry: 'OUT', profit_minor: -20_000, broker_time_unix: NOON - 1_800 })
    expect(answerOf([leg(5, null)], { deals: [lost] })).toEqual({ state: 'no', limit: 'own-daily' })
  })
})

describe('the prop firm’s ceilings (R30, R31), each by its own level 2', () => {
  it('names the daily ceiling at 60 % of it', () => {
    expect(answerOf([leg(30)], PROP_ONLY)).toEqual({ state: 'at_risk', limit: 'prop-daily', pct_tenths: 600 })
    expect(answerOf([leg(29)], PROP_ONLY)).toEqual({ state: 'yes' })
  })

  it('names the limit closest to its end when two are past level 2', () => {
    // 450.00 at risk: 90 % of the daily 500.00, 37.5 % of the total 1,200.00 — and 225 % of his own 200.00, a breach.
    expect(answerOf([leg(45)], PROP_ONLY)).toEqual({ state: 'at_risk', limit: 'prop-daily', pct_tenths: 900 })
    expect(answerOf([leg(45)], { settings: CEILINGS })).toEqual({ state: 'no', limit: 'own-daily' })
  })
})

describe('the leg being sized', () => {
  it('is added to every worst case', () => {
    expect(answerOf([leg(5)], {}, 10_000)).toEqual({ state: 'at_risk', limit: 'own-daily', pct_tenths: 750 })
    expect(answerOf([leg(5)], {}, 15_000)).toEqual({ state: 'no', limit: 'own-daily' })
  })
})

describe('«شانس دوم: ندارد»', () => {
  const total = { limits: { daily_loss_max_bp: null }, settings: { prop_total_dd_max_bp: 1_200 } }
  it('is said once the total already stands at 60 % and the prop gives no second chance', () => {
    expect(surviveOf([], { ...total, floating_minor: -72_000 }).last_chance).toBe(true)
    expect(surviveOf([], { ...total, floating_minor: -71_999 }).last_chance).toBe(false)
    expect(surviveOf([], { ...total, floating_minor: -72_000, settings: { ...total.settings, prop_chance_again: 1 } }).last_chance).toBe(false)
  })
})

describe('a limit with no worst case', () => {
  it('is «نامشخص», never skipped into «بله»', () => {
    const seen = facts({ settings: CEILINGS, positions: [], deals: [] })
    const judged = evaluate(seen, [])
    const total = judged.propDrawdown?.total
    if (judged.budget === null || total === undefined || total === null) throw new Error('no figures')
    const answer = surviveFacts({ budget: judged.budget, propDrawdown: { daily: null, total: { ...total, room_minor: null } }, dailyLossBp: 200, chanceAgain: 1 })
    expect(answer === null ? null : tomorrowAnswer(answer)).toEqual({ state: 'unknown', why: 'room' })
  })
})

describe('nothing to say', () => {
  it('when no limit is set at all', () => {
    expect(answerOf([leg(5)], { limits: { daily_loss_max_bp: null } })).toBeNull()
  })

  it('when today’s deals were not read', () => {
    const seen = facts({ today: 'unread' })
    expect(evaluate(seen, []).survive).toBeNull()
  })

  it('freezes each answer as its state, and none as none', () => {
    expect(frozenState(surviveOf([leg(15)]))).toBe('at_risk')
    expect(frozenState(surviveOf([leg(5, null)]))).toBe('unknown')
    expect(frozenState(surviveOf([], { limits: { daily_loss_max_bp: null } }))).toBeNull()
    expect(frozenState(null)).toBeNull()
  })
})
