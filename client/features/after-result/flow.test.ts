import { describe, expect, it } from 'vitest'

import type { AfterResultFact } from '../../../shared/schemas/after-result.ts'
import { choiceOfKey, opensByItself, queueOf, screenOf, unansweredOf, withArrivals, withWritten, type Written } from './flow.ts'

/** HOUG-1's dialog after a result — the owner's Q1 (reachability) and Q2 (the queue) of 2026-11-19, as cases. */
const fact = (id: string, over: Partial<AfterResultFact> = {}): AfterResultFact => ({
  result_card_id: id, trade_card_id: `t-${id}`, day: '2026-11-19', closed_at: '2026-11-19T10:00:00+03:30',
  symbol: 'XAUUSD', direction: 'LONG', setup_id: null, mood: null, adherence: null, trigger: null, trigger_asked: true, ...over,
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
    const written = withWritten(withWritten(NONE, 'r1', 'adherence'), 'r1', 'trigger')
    expect(screenOf(seen, seen, written)).toMatchObject({ question: 'mood', result: 2, results: 2, step: 1, steps: 2 })
    expect(screenOf(seen, seen, withWritten(withWritten(written, 'r2', 'mood'), 'r2', 'adherence'))).toBeNull()
  })

  it('passes over a result the read no longer brings — answered elsewhere — and closes with none left', () => {
    expect(screenOf([fact('r1')], [], NONE)).toBeNull()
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
