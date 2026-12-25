import { describe, expect, it } from 'vitest'

import type { DayContextValue } from '../schemas/day-context.ts'
import { evaluate } from './evaluate.ts'
import { againstVerdict, r25AgainstContext, r26NoContext } from './r25-r26-context.ts'
import { DAY_START, GOLD, deal, facts, firedFrom, instantOfBroker, position } from './test-facts.ts'

/**
 * **R25 and R26** (CTX-1, D-561). Every expected value by hand, on the fixture account: 10,000.00 at the day's start
 * and a per-trade limit of 1.00%, so the base risk is 100.00. A long at 4150.00 with its stop at 4140.00 is a 10.00
 * distance: base = 10,000 × 100 × 100 / (1,000 × 10,000) = 10 hundredths, 0.10 lot; against the context × 0.50 = 0.05.
 *
 * Red-proofs, each against this file alone (three): the day's last call used in place of the call in force at the
 * fill; the weight left out of R25's size; a fill before any call taken as having a context — each turned a case red.
 * DAY-SYMBOLS-1 (D-1221), two more: R25, then R26, reading every symbol's calls.
 */
const at = (hours: number, minutes: number): number => DAY_START + hours * 3600 + minutes * 60
const call = (context: DayContextValue, brokerTime: number, symbol: string | null = 'XAUUSD') => ({ symbol, context, set_at: instantOfBroker(brokerTime) })

/** An opening deal and the position it opened, one number for both. */
function filled(lots: number, more: { direction?: 'LONG' | 'SHORT'; stop?: number | null; time?: number; symbol?: string } = {}) {
  const direction = more.direction ?? 'LONG'
  const symbol = more.symbol ?? 'XAUUSD'
  const opening = deal({ symbol, entry: 'IN', deal_type: direction === 'LONG' ? 'BUY' : 'SELL', volume_lots_hundredths: lots, broker_time_unix: more.time ?? at(10, 0) })
  const open = position({
    symbol,
    ticket: `POSITION:${String(opening.position_id)}`, direction, volume_lots_hundredths: lots,
    stop_scaled: more.stop === undefined ? (direction === 'LONG' ? 414_000 : 416_000) : more.stop,
  })
  return { deals: [opening], positions: [open] }
}

const judge = (rule: typeof r25AgainstContext, input: Parameters<typeof facts>[0]) => evaluate(facts(input), []).alerts.filter((alert) => alert.rule === rule.id)

describe('againstVerdict — R25’s decision, pure', () => {
  const base = { instrument: GOLD, entryScaled: 415_000, baseRiskMinor: 10_000, weightBp: 5_000 }
  it.each([
    { name: 'a long of 0.06 over the 0.05 allowed', direction: 'LONG', stop: 414_000, lots: 6, verdict: { state: 'over', allowed_lots_hundredths: 5 } },
    { name: 'a long of exactly the 0.05 allowed', direction: 'LONG', stop: 414_000, lots: 5, verdict: { state: 'within', allowed_lots_hundredths: 5 } },
    { name: 'a short of 0.06, its stop above', direction: 'SHORT', stop: 416_000, lots: 6, verdict: { state: 'over', allowed_lots_hundredths: 5 } },
    { name: 'no stop yet', direction: 'LONG', stop: null, lots: 50, verdict: { state: 'no-distance' } },
    { name: 'a stop at break-even', direction: 'LONG', stop: 415_000, lots: 50, verdict: { state: 'no-distance' } },
    { name: 'a stop beyond the entry', direction: 'LONG', stop: 416_000, lots: 50, verdict: { state: 'no-distance' } },
  ] as const)('$name', ({ direction, stop, lots, verdict }) => {
    expect(againstVerdict({ ...base, direction, stopScaled: stop, lotsHundredths: lots })).toEqual(verdict)
  })

  it('weighs by the context: at 1.00 the same 0.06 is within the 0.10', () => {
    expect(againstVerdict({ ...base, weightBp: 10_000, direction: 'LONG', stopScaled: 414_000, lotsHundredths: 6 })).toEqual({ state: 'within', allowed_lots_hundredths: 10 })
  })

  it('allows nothing below the minimum lot, so any fill is over it', () => {
    expect(againstVerdict({ ...base, baseRiskMinor: 100, direction: 'LONG', stopScaled: 414_000, lotsHundredths: 1 })).toEqual({ state: 'over', allowed_lots_hundredths: 0 })
  })
})

describe('R25 — a fill against the day’s context, larger than it allows', () => {
  it('fires at level 2 for a long of 0.06 on a down day, with what it measured', () => {
    const [alert] = judge(r25AgainstContext, { ...filled(6), contexts: [call('DOWN', DAY_START)] })
    expect(alert).toMatchObject({ rule: 'R25', level: 2, step: 0, measured: { symbol: 'XAUUSD', direction: 'LONG', context: 'DOWN', volume_lots_hundredths: 6, allowed_lots_hundredths: 5, weight_bp: 5_000, base_risk_minor: 10_000 } })
  })

  it.each([
    ['with the context', 'UP'],
    ['on a range day', 'RANGE'],
  ] as const)('is silent for a fill %s, however large', (_label, context) => {
    expect(judge(r25AgainstContext, { ...filled(50), contexts: [call(context, DAY_START)] })).toEqual([])
  })

  it('is silent at exactly the size the context allows', () => {
    expect(judge(r25AgainstContext, { ...filled(5), contexts: [call('DOWN', DAY_START)] })).toEqual([])
  })

  it('judges a short against an up day the same way', () => {
    expect(judge(r25AgainstContext, { ...filled(6, { direction: 'SHORT' }), contexts: [call('UP', DAY_START)] })).toHaveLength(1)
  })

  it('reads its weight from his settings', () => {
    expect(judge(r25AgainstContext, { ...filled(6), contexts: [call('DOWN', DAY_START)], settings: { ctx_against_bp: 10_000 } })).toEqual([])
  })

  /** His example: نزولی at 08:10, رنج at 09:43. The 09:42 long was against the day; the 09:44 one was in a range. */
  it('judges by the call in force at the fill, never the day’s last', () => {
    const contexts = [call('DOWN', at(8, 10)), call('RANGE', at(9, 43))]
    expect(judge(r25AgainstContext, { ...filled(6, { time: at(9, 42) }), contexts })).toHaveLength(1)
    expect(judge(r25AgainstContext, { ...filled(6, { time: at(9, 44) }), contexts })).toEqual([])
  })

  it('waits for a stop, and judges on the first look that has one', () => {
    const contexts = [call('DOWN', DAY_START)]
    const stopless = filled(6, { stop: null })
    expect(judge(r25AgainstContext, { ...stopless, contexts })).toEqual([])
    expect(judge(r25AgainstContext, { deals: stopless.deals, positions: stopless.positions.map((open) => ({ ...open, stop_scaled: 414_000 })), contexts })).toHaveLength(1)
  })

  it('fires once per position', () => {
    const input = facts({ ...filled(6), contexts: [call('DOWN', DAY_START)] })
    const first = r25AgainstContext.judge({ facts: input, ...evaluate(input, []), fired: [] })
    if (first === 'unavailable' || first === 'no-recorder') throw new Error('judged above')
    expect(r25AgainstContext.judge({ facts: input, ...evaluate(input, []), fired: firedFrom(first) })).toEqual([])
  })

  it('is off on an account with no per-trade limit, and does not judge a position already closed', () => {
    expect(judge(r25AgainstContext, { ...filled(6), contexts: [call('DOWN', DAY_START)], limits: { risk_pct_max_bp: null } })).toEqual([])
    expect(judge(r25AgainstContext, { deals: filled(6).deals, positions: [], contexts: [call('DOWN', DAY_START)] })).toEqual([])
  })
})

describe('R26 — a fill while the day has no context', () => {
  it('fires at level 1 for a fill made before any call, once per position', () => {
    const input = { ...filled(5, { time: at(8, 0) }), contexts: [call('UP', at(8, 10))] }
    const alerts = judge(r26NoContext, input)
    expect(alerts).toMatchObject([{ rule: 'R26', level: 1, step: 0, measured: { symbol: 'XAUUSD', direction: 'LONG' } }])
    expect(evaluate(facts(input), firedFrom(alerts)).alerts.filter((alert) => alert.rule === 'R26')).toEqual([])
  })

  it('fires on a day with no call at all, and is silent once one was made before the fill', () => {
    expect(judge(r26NoContext, { ...filled(5), contexts: [] })).toHaveLength(1)
    expect(judge(r26NoContext, { ...filled(5, { time: at(8, 10) }), contexts: [call('UP', at(8, 10))] })).toEqual([])
  })
})

/**
 * **A call is one symbol's** (DAY-SYMBOLS-1, D-1221) — what 12-15 got wrong: an index's fill judged by gold's structure.
 * The second instrument is priced as gold is, so 0.06 against a down day is over the 0.05 allowed, as above.
 */
describe('a fill is judged by its own symbol’s calls', () => {
  const instruments = new Map([['XAUUSD', GOLD], ['US500', GOLD]])
  const index = filled(6, { symbol: 'US500' })

  it('R25 is silent on another symbol’s fill, however far it is against this one’s day', () => {
    const contexts = [call('DOWN', DAY_START, 'XAUUSD')]
    expect(judge(r25AgainstContext, { ...index, instruments, contexts })).toEqual([])
    expect(judge(r25AgainstContext, { ...filled(6), instruments, contexts })).toHaveLength(1)
  })

  it('R26 fires for the symbol with no call, though another symbol has one', () => {
    const contexts = [call('DOWN', DAY_START, 'XAUUSD')]
    expect(judge(r26NoContext, { ...index, instruments, contexts })).toMatchObject([{ level: 1, measured: { symbol: 'US500', direction: 'LONG' } }])
    expect(judge(r26NoContext, { ...filled(6), instruments, contexts })).toEqual([])
  })

  it('two fills in one look, each by its own: gold against its day is R25’s, the index with no call is R26’s', () => {
    const gold = filled(6)
    const both = { deals: [...gold.deals, ...index.deals], positions: [...gold.positions, ...index.positions], instruments, contexts: [call('DOWN', DAY_START, 'XAUUSD')] }
    expect(judge(r25AgainstContext, both).map((alert) => alert.measured.symbol)).toEqual(['XAUUSD'])
    expect(judge(r26NoContext, both).map((alert) => alert.measured.symbol)).toEqual(['US500'])
  })

  it('a later call on another symbol does not replace this one’s', () => {
    const contexts = [call('DOWN', DAY_START, 'US500'), call('UP', at(9, 0), 'XAUUSD')]
    expect(judge(r25AgainstContext, { ...index, instruments, contexts })).toMatchObject([{ measured: { symbol: 'US500', context: 'DOWN' } }])
    expect(judge(r26NoContext, { ...index, instruments, contexts })).toEqual([])
  })

  it('a call from before the symbols is every symbol’s: R25 judges by it and R26 is answered', () => {
    const contexts = [call('DOWN', DAY_START, null)]
    expect(judge(r25AgainstContext, { ...index, instruments, contexts })).toHaveLength(1)
    expect(judge(r26NoContext, { ...index, instruments, contexts })).toEqual([])
  })
})
