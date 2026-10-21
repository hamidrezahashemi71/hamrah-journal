import { describe, expect, it } from 'vitest'

import { evaluate } from './evaluate.ts'
import { facts, firedFrom } from './test-facts.ts'

/**
 * **R29 — a mood that ends the day** (GREEN-2, Q1, D-665). Worked against `test-facts.ts`' day. Its default set is his
 * three: IMPATIENT, GREEDY, ANGRY.
 *
 * Red-proofs, each against this file alone: the gate read off the latest mood instead of every mood of the day; a
 * level of 2; `step` taken from the row count, so a second gated mood fired again — each turned a case below red.
 */
const r29 = (moods: { mood: 'CALM' | 'GREEDY' | 'IMPATIENT' | 'TIRED'; at: string }[], fired = firedFrom([]), settings = {}) =>
  evaluate(facts({ moods, settings }), fired).alerts.filter((alert) => alert.rule === 'R29')

const CALM = { mood: 'CALM' as const, at: '2026-10-12T06:30:00.000Z' }
const GREEDY = { mood: 'GREEDY' as const, at: '2026-10-12T07:42:00.000Z' }
const IMPATIENT = { mood: 'IMPATIENT' as const, at: '2026-10-12T08:10:00.000Z' }

describe('R29 — a mood that ends the day', () => {
  it('is silent while no mood of the day is one of his', () => {
    expect(r29([])).toEqual([])
    expect(r29([CALM, { mood: 'TIRED', at: '2026-10-12T07:00:00.000Z' }])).toEqual([])
  })

  it('fires level 3, once, naming the first of his moods of the day', () => {
    expect(r29([CALM, GREEDY])).toEqual([{ rule: 'R29', level: 3, subject: '', step: 0, measured: { mood: 'GREEDY', mood_at: GREEDY.at } }])
  })

  it('stays fired: a calm mood after it does not clear it, and a second of his moods does not fire it again', () => {
    const first = r29([CALM, GREEDY])
    expect(r29([CALM, GREEDY, CALM], firedFrom(first))).toEqual([])
    expect(r29([CALM, GREEDY, IMPATIENT], firedFrom(first))).toEqual([])
    // Judged on a later tick that never saw the gated mood as the latest, it still fires on it.
    expect(r29([GREEDY, { ...CALM, at: '2026-10-12T09:00:00.000Z' }])).toMatchObject([{ measured: { mood: 'GREEDY' } }])
  })

  it('reads his own set, and an empty set is off', () => {
    expect(r29([GREEDY], firedFrom([]), { end_moods: ['TIRED'] })).toEqual([])
    expect(r29([{ mood: 'TIRED', at: GREEDY.at }], firedFrom([]), { end_moods: ['TIRED'] })).toHaveLength(1)
    expect(r29([GREEDY, IMPATIENT], firedFrom([]), { end_moods: [] })).toEqual([])
  })

  it('is judged with no MetaTrader read at all — its facts are the journal’s', () => {
    const blind = evaluate(facts({ today: 'unread', history: null, moods: [GREEDY] }), [])
    expect(blind.alerts.map((alert) => alert.rule)).toContain('R29')
    expect(blind.unavailable).not.toContain('R29')
  })
})
