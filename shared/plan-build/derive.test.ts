import { describe, expect, it } from 'vitest'
import { z } from 'zod'

import { assertPlanSourcesHold, PlanSourcesSchema } from '../schemas/plan-sources.ts'
import { derivePlan, familyOf, structureOf, targetOf, type DeriveInput } from './derive.ts'
import type { EntryLevel, PackLevel } from './facts.ts'
import { planSourcesOf } from './sources.ts'

/**
 * **The derivation, against a fixed bar pack** (PLAN-3 item 2, D-835/D-836) — XAUUSD at two decimals, ATR 1.50, and
 * one of each named level. Then a property over many packs: a target is always a level of the pack or a measured move
 * between two of them, never arithmetic on the stop, and every stored derivation holds together.
 *
 * Red-proofs, each against this file alone: `targetOf` returning `entry ± 2 × (entry − stop)`; `structureOf` reading a
 * tested level's own figure rather than its extreme touch; `bufferScaled` flooring instead of rounding away — each
 * turned a case below red.
 */
const PACK: readonly PackLevel[] = [
  { source: 'PREV_DAY_HIGH', n: null, level: 417_660, low: 416_900, high: 417_660 },
  { source: 'PREV_DAY_LOW', n: null, level: 413_200, low: 413_200, high: 414_000 },
  { source: 'SESSION_HIGH', n: null, level: 416_500, low: 415_800, high: 416_500 },
  { source: 'SESSION_LOW', n: null, level: 414_500, low: 414_500, high: 415_100 },
  { source: 'TESTED_HIGH', n: 3, level: 416_000, low: 415_950, high: 416_080 },
  { source: 'TESTED_LOW', n: 2, level: 413_800, low: 413_750, high: 413_900 },
]
const ATR = 150

const on = (source: PackLevel['source']): EntryLevel => {
  const level = PACK.find((one) => one.source === source)
  if (level === undefined) throw new Error(source)
  return { source, scaled: level.level, low: level.low, high: level.high }
}
const facts = (entry: EntryLevel | null, more: Partial<DeriveInput> = {}): DeriveInput => ({ entry, atr_scaled: ATR, candidates: PACK, refused_figure: null, ...more })

describe('derivePlan — the fixed pack', () => {
  it('sells the day’s high (BLSH): stop 1 ATR above it, target the next level down', () => {
    expect(derivePlan(facts(on('PREV_DAY_HIGH')), { direction: 'SHORT', kHundredths: 100 })).toEqual({
      level: { source: 'PREV_DAY_HIGH', scaled: 417_660 },
      structure_scaled: 417_660,
      stop: { k_hundredths: 100, scaled: 417_810 },
      target: { rule: 'NEXT_LEVEL', source: 'SESSION_HIGH', scaled: 416_500 },
      gaps: { entry: null, stop: null, target: null },
    })
  })

  it('buys through the day’s high (TREND): nothing above, so a measured move of the level behind it', () => {
    const derived = derivePlan(facts(on('PREV_DAY_HIGH')), { direction: 'LONG', kHundredths: 100 })
    expect(derived.stop).toEqual({ k_hundredths: 100, scaled: 417_510 })
    // 4176.60 + (4176.60 − 4165.00) = 4188.20
    expect(derived.target).toEqual({ rule: 'MEASURED_MOVE', from: 'SESSION_HIGH', from_scaled: 416_500, scaled: 418_820 })
  })

  it('puts a tested level’s stop beyond its extreme touch, not its latest', () => {
    const short = derivePlan(facts(on('TESTED_HIGH')), { direction: 'SHORT', kHundredths: 100 })
    expect([short.structure_scaled, short.stop?.scaled, short.target?.scaled]).toEqual([416_080, 416_230, 414_500])
    const long = derivePlan(facts(on('TESTED_LOW')), { direction: 'LONG', kHundredths: 100 })
    expect([long.structure_scaled, long.stop?.scaled, long.target?.scaled]).toEqual([413_750, 413_600, 414_500])
  })

  it('rounds k × ATR away from the structure — a buffer is never less than its factor', () => {
    expect(derivePlan(facts(on('PREV_DAY_HIGH')), { direction: 'SHORT', kHundredths: 150 }).stop?.scaled).toBe(417_660 + 225)
    expect(derivePlan(facts(on('PREV_DAY_HIGH'), { atr_scaled: 151 }), { direction: 'SHORT', kHundredths: 150 }).stop?.scaled).toBe(417_660 + 227) // 226.5 → 227
    expect(derivePlan(facts(on('PREV_DAY_LOW'), { atr_scaled: 151 }), { direction: 'LONG', kHundredths: 150 }).stop?.scaled).toBe(413_200 - 227)
  })

  it('leaves the stop empty with its reason when no ATR was read, and still names the target', () => {
    const derived = derivePlan(facts(on('PREV_DAY_HIGH'), { atr_scaled: null }), { direction: 'SHORT', kHundredths: 100 })
    expect([derived.stop, derived.gaps.stop, derived.target?.scaled]).toEqual([null, 'NO_ATR', 416_500])
  })

  it('derives nothing from a scenario price the pack does not hold, and says so', () => {
    expect(derivePlan(facts(null, { refused_figure: '4171.23' }), { direction: 'LONG', kHundredths: 100 })).toEqual({
      level: null, structure_scaled: null, stop: null, target: null, gaps: { entry: 'NOT_IN_PACK', stop: 'NO_LEVEL', target: 'NO_LEVEL' },
    })
  })

  it('has no target when the pack has no level on either side, and never invents one', () => {
    const alone = [PACK[0]].filter((level): level is PackLevel => level !== undefined)
    const derived = derivePlan(facts(on('PREV_DAY_HIGH'), { candidates: alone }), { direction: 'SHORT', kHundredths: 100 })
    expect([derived.target, derived.gaps.target]).toEqual([null, 'NO_NEXT_LEVEL'])
  })

  it('refuses a measured move that would fall to zero or below', () => {
    const low: PackLevel = { source: 'SESSION_LOW', n: null, level: 100, low: 100, high: 120 }
    const high: PackLevel = { source: 'SESSION_HIGH', n: null, level: 300, low: 280, high: 300 }
    expect(targetOf([low, high], 100, 'SHORT')).toBeNull() // 2 × 1.00 − 3.00
  })
})

describe('familyOf — the stop’s setup type (owner’s ruling)', () => {
  it.each([
    ['SP2L_E1', 'RANGE', 'SP2L'], ['SP2L_E2', 'WITH', 'SP2L'],
    [null, 'WITH', 'TREND'], ['FIRST_TOUCH', 'WITH', 'TREND'],
    [null, 'RANGE', 'BLSH'], [null, 'AGAINST', 'BLSH'], ['BREAK_TEST', 'UNSET', 'BLSH'],
  ] as const)('%s on %s → %s', (entryType, alignment, family) => {
    expect(familyOf(entryType, alignment)).toBe(family)
  })
})

describe('structureOf', () => {
  it('is a day’s or a session’s extreme itself, whatever its hour’s band', () => {
    expect(structureOf(on('PREV_DAY_HIGH'), 'LONG')).toBe(417_660) // the band's low 4169.00 is the hour, not structure
    expect(structureOf(on('SESSION_LOW'), 'SHORT')).toBe(414_500)
  })
})

/** A small deterministic generator, so the property is the same on every run. */
function packs(count: number): { pack: PackLevel[]; atr: number }[] {
  let seed = 7
  const next = (below: number): number => { seed = (seed * 48_271) % 2_147_483_647; return seed % below }
  const sources = ['PREV_DAY_HIGH', 'PREV_DAY_LOW', 'SESSION_HIGH', 'SESSION_LOW', 'TESTED_HIGH', 'TESTED_LOW'] as const
  return Array.from({ length: count }, () => {
    const pack = sources.filter(() => next(4) > 0).map((source): PackLevel => {
      const level = 400_000 + next(20_000)
      const spread = next(200)
      return { source, n: source.startsWith('TESTED') ? 2 + next(4) : null, level, low: level - spread, high: level + next(200) }
    })
    return { pack, atr: 1 + next(500) }
  })
}

describe('the property: structure, never arithmetic', () => {
  const held = PlanSourcesSchema.superRefine(assertPlanSourcesHold)
  it('gives every target as a level of the pack or a measured move between two, and every derivation holds together', () => {
    let judged = 0
    for (const { pack, atr } of packs(300)) {
      for (const level of pack) {
        for (const direction of ['LONG', 'SHORT'] as const) {
          const entry: EntryLevel = { source: level.source, scaled: level.level, low: level.low, high: level.high }
          const kHundredths = [50, 100, 150, 250][judged % 4] ?? 100
          const derived = derivePlan({ entry, atr_scaled: atr, candidates: pack, refused_figure: null }, { direction, kHundredths })
          const levels = pack.map((one) => one.level)
          const target = derived.target
          if (target !== null) {
            const allowed = target.rule === 'NEXT_LEVEL' ? levels : levels.map((from) => 2 * entry.scaled - from)
            expect(allowed).toContain(target.scaled)
          }
          const sources = planSourcesOf(derived, { symbol: 'XAUUSD', direction, family: 'BLSH', atr_scaled: atr, lots_hundredths: null, rule: { rule: 'B', reason: 'RANGE' }, proposal: null })
          expect(held.safeParse(sources).success, JSON.stringify(sources)).toBe(true)
          judged += 1
        }
      }
    }
    expect(judged).toBeGreaterThan(1_000)
  })

  it('refuses a stored derivation whose stop is not its own formula — a label that would lie', () => {
    const derived = derivePlan(facts(on('PREV_DAY_HIGH')), { direction: 'SHORT', kHundredths: 100 })
    const sources = planSourcesOf(derived, { symbol: 'XAUUSD', direction: 'SHORT', family: 'BLSH', atr_scaled: ATR, lots_hundredths: 10, rule: { rule: 'B', reason: 'RANGE' }, proposal: null })
    const parse = (value: unknown): z.ZodSafeParseResult<unknown> => held.safeParse(value)
    expect(parse(sources).success).toBe(true)
    expect(parse({ ...sources, stop: { k_hundredths: 100, scaled: 417_900 } }).success).toBe(false)
    expect(parse({ ...sources, target: { rule: 'MEASURED_MOVE', from: 'SESSION_HIGH', from_scaled: 416_500, scaled: 416_000 } }).success).toBe(false)
    expect(parse({ ...sources, level: null }).success).toBe(false)
    expect(parse({ ...sources, structure_scaled: 417_000 }).success).toBe(false) // on the winning side of a SHORT's level
  })
})
