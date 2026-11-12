import { describe, expect, it } from 'vitest'

import type { RuleGrade } from '../schemas/grade.ts'
import type { PlanBuildFacts } from './facts.ts'
import { approxFiguresAt, noRoomToMeasuredMove, prepGradeOf, prepPlaceOf } from './prep-place.ts'

/**
 * **A prep level's grade by its place** (UX-8 A4, the owner's ruling of 2026-11-12, D-979) — an UP day at the 09:30 close
 * 4100.13 (F1's settled close): OR-H 4134.39 is the first level ahead, PDH 4180.00 a later one, OR-L 4054.22 and PDL
 * 4020.00 behind; ATR5 4.27. Red-proof, this file alone: `prepGradeOf` returning the rule's grade — every level was A.
 */
const CLOSE = 410_013
const LEVELS = [{ kind: 'PDH', scaled: 418_000 }, { kind: 'PDL', scaled: 402_000 }, { kind: 'OR-H', scaled: 413_439 }, { kind: 'OR-L', scaled: 405_422 }] as const
const WITH: RuleGrade = { rule: 'A', reason: 'WITH' }

const factsAt = (level: number, mm: number | null = 421_422, close: number | null = CLOSE): PlanBuildFacts => ({
  symbol: 'XAUUSD', price_scale: 100, direction: 'LONG', atr_scaled: null, entry: { source: 'OR_HIGH', scaled: level, low: level, high: level },
  refused_figure: null, candidates: [], proposal: null, chosen_grade: null, trigger: null, analysis_card_id: null,
  after_trigger: { kind: 'OR-H', touches_48h: 3, play: 'PLAY_1', atr1_scaled: 162, atr5_scaled: 427, structural_scaled: mm, levels: [...LEVELS], close_scaled: close },
})

describe('the place of a level against the 09:30 close', () => {
  it('UP: the lowest level above the close is the nearest ahead; a higher one is further; one at or below it is behind', () => {
    expect(prepPlaceOf(413_439, LEVELS, CLOSE, 'LONG')).toBe('AHEAD_NEAREST')
    expect(prepPlaceOf(418_000, LEVELS, CLOSE, 'LONG')).toBe('AHEAD_FURTHER')
    expect(prepPlaceOf(405_422, LEVELS, CLOSE, 'LONG')).toBe('BEHIND')
    expect(prepPlaceOf(CLOSE, [{ scaled: CLOSE }], CLOSE, 'LONG')).toBe('BEHIND')
  })

  it('DOWN, the mirror: the highest level below the close is the nearest ahead', () => {
    expect(prepPlaceOf(405_422, LEVELS, CLOSE, 'SHORT')).toBe('AHEAD_NEAREST')
    expect(prepPlaceOf(402_000, LEVELS, CLOSE, 'SHORT')).toBe('AHEAD_FURTHER')
    expect(prepPlaceOf(413_439, LEVELS, CLOSE, 'SHORT')).toBe('BEHIND')
  })

  it('no room: the measured move ahead of the level and under 1.0×ATR5 away — and never one behind it', () => {
    expect(noRoomToMeasuredMove(418_000, 418_200, 427, 'LONG')).toBe(true)
    expect(noRoomToMeasuredMove(418_000, 418_427, 427, 'LONG')).toBe(false)
    expect(noRoomToMeasuredMove(418_000, 417_900, 427, 'LONG')).toBe(false)
    expect(noRoomToMeasuredMove(418_000, null, 427, 'LONG')).toBe(false)
  })
})

describe('the grade (on a news-free day of his trend call)', () => {
  it('A for the first level ahead, B for a later one and for one behind, C for one with its measured move under 1R away', () => {
    expect(prepGradeOf(WITH, factsAt(413_439), 'LONG')).toEqual({ rule: 'A', reason: 'AHEAD_NEAREST' })
    expect(prepGradeOf(WITH, factsAt(418_000), 'LONG')).toEqual({ rule: 'B', reason: 'AHEAD_FURTHER' })
    expect(prepGradeOf(WITH, factsAt(405_422), 'LONG')).toEqual({ rule: 'B', reason: 'BEHIND' })
    expect(prepGradeOf(WITH, factsAt(418_000, 418_200), 'LONG')).toEqual({ rule: 'C', reason: 'NO_ROOM' })
  })

  it('leaves every other grade as the rule gave it: news, a range, against, no call — and a run that says no close', () => {
    for (const base of [{ rule: 'C', reason: 'NEWS' }, { rule: 'B', reason: 'RANGE' }, { rule: 'C', reason: 'AGAINST' }, { rule: null, reason: 'UNSET' }] as const) {
      expect(prepGradeOf(base, factsAt(418_000, 418_200), 'LONG')).toEqual(base)
    }
    expect(prepGradeOf(WITH, factsAt(418_000, 418_200, null), 'LONG')).toEqual(WITH)
  })
})

describe('the approximate figures', () => {
  it('stop one ATR5 behind the level, target two ahead — either side', () => {
    expect(approxFiguresAt(410_705, 427, 'LONG')).toEqual({ stop: 410_278, target: 411_559 })
    expect(approxFiguresAt(410_705, 427, 'SHORT')).toEqual({ stop: 411_132, target: 409_851 })
  })
})
