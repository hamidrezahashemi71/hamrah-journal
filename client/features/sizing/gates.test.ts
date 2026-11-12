import { describe, expect, it } from 'vitest'

import { ENTRY_TYPES } from '../../../shared/schemas/entry-type.ts'
import { dayGates, entryGate } from './gates.ts'

/**
 * **The sizing panel's gate rows** (GREEN-2 Q1; GREEN-3) — which rows a day and an entry raise, in which order, and in
 * whose words. Red-proofs, each against this file alone: the FIRST_TOUCH row given the brief's text instead of his
 * setting; raised for every entry type; the day's end drawn as a caution rather than shut.
 */
const WORDS = {
  q1: (mood: string) => `✖ Q1 — ${mood}`,
  dayEnded: '✖ روز تمام شده',
  missedUrge: '⚠ بعد از ستاپ از دست‌رفته — حس جبران؟',
  firstTouch: (text: string) => `⚠ ${text}`,
}
const QUIET = { gate: null, day_end: null, missed_urge: null }

describe('the day’s rows', () => {
  it('raises none on a quiet day', () => {
    expect(dayGates(QUIET, WORDS)).toEqual([])
  })

  it('raises Q1 and the day’s end as shut, and the urge as a caution — in that order', () => {
    const today = {
      gate: { mood: 'GREEDY' as const, at: '2026-10-21T07:00:00.000Z', silenced: false },
      day_end: { ended_by: 'TWO_TRADES' as const, at: '2026-10-21T08:00:00.000Z', note: null },
      missed_urge: { at: '2026-10-21T07:30:00.000Z' },
    }
    expect(dayGates(today, WORDS)).toEqual([
      { key: 'Q1', mark: 'shut', text: '✖ Q1 — GREEDY' },
      { key: 'DAY_END', mark: 'shut', text: '✖ روز تمام شده' },
      { key: 'MISSED_URGE', mark: 'warn', text: '⚠ بعد از ستاپ از دست‌رفته — حس جبران؟' },
    ])
  })
})

describe('the entry’s row', () => {
  it('warns a FIRST_TOUCH entry in the words of his setting', () => {
    expect(entryGate('FIRST_TOUCH', 'تاچ اول — زیر 0.5R، صبر کن', WORDS)).toEqual([{ key: 'FIRST_TOUCH', mark: 'warn', text: '⚠ تاچ اول — زیر 0.5R، صبر کن' }])
  })

  it('says nothing for any other entry, for none chosen, or while his words are not read', () => {
    for (const type of ENTRY_TYPES.filter((one) => one !== 'FIRST_TOUCH')) expect(entryGate(type, 'x', WORDS)).toEqual([])
    expect(entryGate(null, 'x', WORDS)).toEqual([])
    expect(entryGate('FIRST_TOUCH', null, WORDS)).toEqual([])
  })
})
