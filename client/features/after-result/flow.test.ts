import { describe, expect, it } from 'vitest'

import type { AfterResultFact, AfterResultLeg } from '../../../shared/schemas/after-result.ts'
import { choiceOfKey, opensByItself, queueOf, screenOf, stillMissing, unansweredOf, unitsOf, withArrivals, withWritten, type Written } from './flow.ts'

/** HOUG-1's dialog after a result — the owner's Q1 (reachability) and Q2 (the queue) of 2026-11-19, as cases. */
/** A fact's one leg, carrying the fact's own answers — a lone trade, as every case before UX-12 item 8. */
const leg = (id: string, over: Partial<AfterResultFact> = {}): AfterResultLeg => ({
  trade_card_id: id, volume_lots_hundredths: 10, closed_at: null, adherence: over.adherence ?? null, trigger: over.trigger ?? null,
})
const fact = (id: string, over: Partial<AfterResultFact> = {}): AfterResultFact => ({
  result_card_id: id, trade_card_id: `t-${id}`, day: '2026-11-19', closed_at: '2026-11-19T10:00:00+03:30',
  symbol: 'XAUUSD', direction: 'LONG', setup_id: null, mood: null, adherence: null, trigger: null, trigger_asked: true,
  plan_card_id: null, legs: [leg(`t-${id}`, over)], ...over,
})
const NONE: Written = new Map()

describe('when it opens by itself (Q1)', () => {
  const pending = [fact('r1')]
  it('opens over nothing, for a result he did not set aside', () => {
    expect(opensByItself({ pending, setAside: new Set(), busy: false, pinned: false })).toBe(true)
  })
  it('waits while another dialog is open — the send, the plan form, the calculator', () => {
    expect(opensByItself({ pending, setAside: new Set(), busy: true, pinned: false })).toBe(false)
  })
  it('never for a result he set aside through the warning, nor when the harness pins it off', () => {
    expect(opensByItself({ pending, setAside: new Set(['r1']), busy: false, pinned: false })).toBe(false)
    expect(opensByItself({ pending, setAside: new Set(), busy: false, pinned: true })).toBe(false)
  })
})

describe('several results in turn (Q2)', () => {
  it('asks today’s pending by itself, set-aside ones only when he presses them', () => {
    const pending = [fact('r1'), fact('r2')]
    expect(queueOf(pending, new Set(['r1']), { mode: 'auto' }).map((one) => one.result_card_id)).toEqual(['r2'])
    expect(queueOf(pending, new Set(['r1']), { mode: 'over', ids: ['r1'] }).map((one) => one.result_card_id)).toEqual(['r1'])
  })

  it('keeps what it opened over, and puts a result that arrives while open last', () => {
    expect(withArrivals([fact('r1')], [fact('r2'), fact('r1')]).map((one) => one.result_card_id)).toEqual(['r1', 'r2'])
  })

  it('asks each result only what is missing, one question per screen, with both counters', () => {
    const seen = [fact('r1', { mood: 'CALM' }), fact('r2', { trigger_asked: false })]
    expect(screenOf(seen, seen, NONE)).toMatchObject({ question: 'adherence', result: 1, results: 2, step: 2, steps: 3 })
    const written = withWritten(withWritten(NONE, ['t-r1'], 'adherence'), ['t-r1'], 'trigger')
    expect(screenOf(seen, seen, written)).toMatchObject({ question: 'mood', result: 2, results: 2, step: 1, steps: 2 })
    expect(screenOf(seen, seen, withWritten(withWritten(written, ['t-r2'], 'mood'), ['t-r2'], 'adherence'))).toBeNull()
  })

  it('passes over a result the read no longer brings — answered elsewhere — and closes with none left', () => {
    expect(screenOf([fact('r1')], [], NONE)).toBeNull()
  })
})

/**
 * **Trades that close together are answered once** (UX-12 item 8, his note #N-86QQX item 12; the owner's ruling of
 * 2026-11-23 14:51; D-1094): a pyramid is one result already — its legs one screen; results of ONE PLAN in the queue
 * together are one unit; different plans stay apart; «جدا پاسخ می‌دهم» splits a unit into its trades; each answer goes to
 * every trade of the unit still waiting for it.
 */
describe('trades that close together', () => {
  const twoLegs = fact('r1', { plan_card_id: 'plan-1', legs: [leg('t-a'), leg('t-b')] })

  it('asks a pyramid’s two legs on one screen, and sends each answer to both', () => {
    const screen = screenOf([twoLegs], [twoLegs], NONE)
    expect(screen).toMatchObject({ question: 'mood', result: 1, results: 1, targets: ['t-a', 't-b'] })
    expect(screen?.unit.trades.map((trade) => trade.leg.trade_card_id)).toEqual(['t-a', 't-b'])
    expect(screenOf([twoLegs], [twoLegs], withWritten(NONE, ['t-a', 't-b'], 'mood'))).toMatchObject({ question: 'adherence', targets: ['t-a', 't-b'] })
  })

  it('asks only the leg still blank — the form answered the other — and still names both in the write', () => {
    const oneAnswered = { ...twoLegs, legs: [leg('t-a', { adherence: 'YES' }), leg('t-b')] }
    // The write names the whole unit, leg 1 first: the server fills blanks only, and judges ONE group (joined through leg 1).
    expect(screenOf([oneAnswered], [oneAnswered], withWritten(NONE, ['t-a', 't-b'], 'mood'))).toMatchObject({ question: 'adherence', targets: ['t-b'], request: ['t-a', 't-b'] })
  })

  it('names in a trigger’s write only the results it is asked of', () => {
    const asked = fact('r1', { plan_card_id: 'plan-1', mood: 'CALM', adherence: 'YES', legs: [leg('t-r1', { adherence: 'YES' })] })
    const notAsked = fact('r2', { plan_card_id: 'plan-1', mood: 'CALM', adherence: 'YES', trigger_asked: false, legs: [leg('t-r2', { adherence: 'YES' })] })
    expect(screenOf([asked, notAsked], [asked, notAsked], NONE)).toMatchObject({ question: 'trigger', targets: ['t-r1'], request: ['t-r1'] })
  })

  it('makes one unit of two results of one plan in the queue together, and keeps another plan’s apart', () => {
    const a = fact('r1', { plan_card_id: 'plan-1' })
    const b = fact('r2', { plan_card_id: 'plan-1' })
    const other = fact('r3', { plan_card_id: 'plan-2' })
    const lone = fact('r4')
    expect(unitsOf([a, other, b, lone], [a, other, b, lone], new Set()).map((unit) => unit.trades.map((trade) => trade.leg.trade_card_id))).toEqual([['t-r1', 't-r2'], ['t-r3'], ['t-r4']])
    expect(screenOf([a, other, b], [a, other, b], NONE)).toMatchObject({ result: 1, results: 2, targets: ['t-r1', 't-r2'] })
  })

  it('splits a unit into its trades with «جدا پاسخ می‌دهم», each then asked on its own', () => {
    const units = unitsOf([twoLegs], [twoLegs], new Set(['plan:plan-1']))
    expect(units.map((unit) => unit.trades.map((trade) => trade.leg.trade_card_id))).toEqual([['t-a'], ['t-b']])
    const mooded = withWritten(NONE, ['t-a', 't-b'], 'mood')
    expect(screenOf([twoLegs], [twoLegs], mooded, new Set(['plan:plan-1']))).toMatchObject({ question: 'adherence', result: 1, results: 2, targets: ['t-a'] })
    expect(screenOf([twoLegs], [twoLegs], withWritten(withWritten(mooded, ['t-a'], 'adherence'), ['t-a'], 'trigger'), new Set(['plan:plan-1']))).toMatchObject({ result: 2, targets: ['t-b'] })
  })

  it('keeps a result asked while one leg waits, and lets it go once every leg is answered', () => {
    const written = withWritten(withWritten(withWritten(NONE, ['t-a', 't-b'], 'mood'), ['t-a', 't-b'], 'adherence'), ['t-a'], 'trigger')
    expect(stillMissing(twoLegs, written)).toEqual(['trigger'])
    expect(stillMissing(twoLegs, withWritten(written, ['t-b'], 'trigger'))).toEqual([])
  })
})

describe('what the warning names', () => {
  it('names this result’s unanswered questions, and how many later results still ask', () => {
    const seen = [fact('r1', { mood: 'CALM' }), fact('r2'), fact('r3', { mood: 'CALM', adherence: 'YES', trigger: 'BOREDOM' })]
    expect(unansweredOf(seen, seen, NONE)).toEqual({ questions: ['adherence', 'trigger'], more: 1 })
  })
})

describe('the keys', () => {
  it('reads 1–n as typed or as the physical key, and nothing past n', () => {
    expect(choiceOfKey({ key: '3' }, 3)).toBe(2)
    expect(choiceOfKey({ key: '۲', code: 'Digit2' }, 8)).toBe(1)
    expect(choiceOfKey({ key: 'End', code: 'Numpad1' }, 6)).toBe(0)
    expect(choiceOfKey({ key: '4' }, 3)).toBeNull()
    expect(choiceOfKey({ key: 'a', code: 'KeyA' }, 8)).toBeNull()
  })
})
