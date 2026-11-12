import { describe, expect, it } from 'vitest'

import type { AlertLevel } from '../../../shared/schemas/alert-event.ts'
import { wordsFor } from '../../app/locale/words.ts'
import { levelCounts, pinnedWhileFolded } from './alertFold.ts'
import { collapseRepeats, sameAs } from './collapse.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'

/**
 * **The day's alerts, folded: one line of counts, and today's level 3 under it** (FIELD-2 item 1, D-630).
 *
 * Red-proofs, each a mutation of `alertFold.ts` run against this file alone, each red: a level with no alert kept in the
 * counts; the counts lowest level first; level 2 pinned beside level 3; a past day's level 3 pinned; the pinned rows
 * reordered.
 */
const en = wordsFor(LIVE_GUARD_WORDS, 'en')
const fa = wordsFor(LIVE_GUARD_WORDS, 'fa')

const row = (id: string, level: AlertLevel, rule = 'R3') => ({ id, level, rule })
const day = [row('a', 1), row('b', 3, 'R2'), row('c', 2), row('d', 1), row('e', 3, 'R13a'), row('f', 3, 'R13a'), row('g', 1)]

describe('levelCounts', () => {
  it('counts each level, highest first', () => {
    expect(levelCounts(day)).toEqual([{ level: 3, count: 3 }, { level: 2, count: 1 }, { level: 1, count: 3 }])
  })

  it('leaves out a level with no alert (§75 Q3)', () => {
    expect(levelCounts([row('a', 1), row('b', 3)])).toEqual([{ level: 3, count: 1 }, { level: 1, count: 1 }])
    expect(levelCounts([])).toEqual([])
  })

  it('reads as the summary line, the digits Latin in Farsi too', () => {
    expect(en.fold.summary(day.length, levelCounts(day))).toBe('7 alerts · Level 3: 3 · Level 2: 1 · Level 1: 3')
    expect(fa.fold.summary(day.length, levelCounts(day))).toBe('7 هشدار · سطح 3: 3 · سطح 2: 1 · سطح 1: 3')
    expect(en.fold.summary(1, levelCounts([row('a', 2)]))).toBe('1 alert · Level 2: 1')
  })
})

describe('pinnedWhileFolded', () => {
  it('today keeps its level-3 alerts in sight, in the day’s order, and nothing else', () => {
    expect(pinnedWhileFolded(day, true).map((alert) => alert.id)).toEqual(['b', 'e', 'f'])
  })

  it('a past day folds its level 3 with the rest (his answer Q2)', () => {
    expect(pinnedWhileFolded(day, false)).toEqual([])
  })

  // UX-8 B1 (D-981): one silence quiets it everywhere — a silenced level 3 folds with the rest. Red-proof, this file
  // alone: the `silenced` filter taken out — 'e' stayed pinned.
  it('a level-3 alert he silenced is not kept in sight; the others are', () => {
    expect(pinnedWhileFolded(day, true, (alert) => alert.id === 'e').map((alert) => alert.id)).toEqual(['b', 'f'])
  })

  it('pinned repeats still fold into one run', () => {
    const runs = collapseRepeats(pinnedWhileFolded(day, true), (alert) => ({ same: sameAs(alert.rule, alert.level), standsAlone: false }))
    expect(runs.map((run) => run.map((alert) => alert.id))).toEqual([['b'], ['e', 'f']])
  })
})
