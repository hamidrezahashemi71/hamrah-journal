import { describe, expect, it } from 'vitest'

import { balanceShown, moodGate, shortMoodName } from './gate.ts'

/**
 * **Q1's gate and G8's default** (GREEN-2, D-664, D-665) — the two pure answers the banner, the sizing row, R29 and
 * the balance veil all read. Red-proofs, each against this file alone: the gate read off the latest row; the
 * default by type inverted (PROP shown); an explicit 1 read as "by type" — each turned a case below red.
 */
const at = (minute: number): string => `2026-10-21T08:${String(minute).padStart(2, '0')}:00.000Z`

describe('moodGate', () => {
  it('opens on the first of his moods, and a calmer one after it does not close it', () => {
    const rows = [{ mood: 'CALM' as const, at: at(0) }, { mood: 'GREEDY' as const, at: at(5) }, { mood: 'CALM' as const, at: at(9) }]
    expect(moodGate(rows, ['IMPATIENT', 'GREEDY', 'ANGRY'])).toEqual({ mood: 'GREEDY', at: at(5) })
  })

  it('stays shut on a day of other moods, and for an empty set', () => {
    expect(moodGate([{ mood: 'TIRED', at: at(0) }], ['GREEDY'])).toBeNull()
    expect(moodGate([{ mood: 'GREEDY', at: at(0) }], [])).toBeNull()
    expect(moodGate([], ['GREEDY'])).toBeNull()
  })
})

describe('shortMoodName', () => {
  it('says the name before the label’s «/», and a name with none whole', () => {
    expect(shortMoodName('GREEDY', 'fa')).toBe('حریص')
    expect(shortMoodName('IMPATIENT', 'fa')).toBe('بی‌قرار')
    expect(shortMoodName('TIRED', 'fa')).toBe('خسته')
    expect(shortMoodName('ANGRY', 'en')).toBe('Angry')
  })
})

describe('balanceShown', () => {
  it('hides it on a PROP account and shows it on any other, until he chooses', () => {
    expect(balanceShown(null, 'PROP')).toBe(false)
    expect(balanceShown(null, 'LIVE')).toBe(true)
    expect(balanceShown(null, 'DEMO')).toBe(true)
  })

  it('follows his choice over the type, either way', () => {
    expect(balanceShown(1, 'PROP')).toBe(true)
    expect(balanceShown(0, 'LIVE')).toBe(false)
  })
})
