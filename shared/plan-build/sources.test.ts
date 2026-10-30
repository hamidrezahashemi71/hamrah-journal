import { describe, expect, it } from 'vitest'

import type { PlanSources } from '../schemas/plan-sources.ts'
import { entryFarOf } from './entry-far.ts'
import { rulesOf } from './rules.ts'
import { sourcesOf, type PlanFigures } from './sources.ts'

/**
 * **Labels by comparison, the warn row, and the rules** (PLAN-3 items 2–4, D-838). A SHORT built on yesterday's high:
 * entry 4176.60, stop 4178.10 (BLSH, 1 ATR), target 4165.00, 0.10 lot, grade B by the rule.
 *
 * Red-proofs, each against this file alone: `labelled` returning the derived source for any figure; `entryFarOf`
 * comparing with `>=`; SP2L's invalidation as an M5 close — each turned a case below red.
 */
const SOURCES: PlanSources = {
  symbol: 'XAUUSD', direction: 'SHORT', atr_scaled: 150, family: 'BLSH',
  level: { source: 'PREV_DAY_HIGH', scaled: 417_660 }, structure_scaled: 417_660,
  stop: { k_hundredths: 100, scaled: 417_810 },
  target: { rule: 'NEXT_LEVEL', source: 'SESSION_HIGH', scaled: 416_500 },
  lots_hundredths: 10,
  grade: { rule: 'B', reason: 'RANGE' },
  proposal: null,
}
const BUILT: PlanFigures = { entry_price_scaled: 417_660, stop_price_scaled: 417_810, target_price_scaled: 416_500, volume_lots_hundredths: 10, grade: 'B' }

describe('sourcesOf', () => {
  it('labels every prefilled figure with where it came from', () => {
    expect(sourcesOf(BUILT, SOURCES)).toEqual({
      entry: { from: 'LEVEL', source: 'PREV_DAY_HIGH' },
      stop: { from: 'STOP', k_hundredths: 100, family: 'BLSH' },
      target: { from: 'TARGET', target: SOURCES.target, level: 'PREV_DAY_HIGH' },
      lots: { from: 'PANEL' },
      grade: { from: 'RULE', reason: 'RANGE' },
    })
  })

  it('says «دستی» for a figure typed over — and its source again when the derived figure is typed back', () => {
    const typed = sourcesOf({ ...BUILT, stop_price_scaled: 417_900, grade: 'A' }, SOURCES)
    expect([typed.stop, typed.grade, typed.entry?.from]).toEqual([{ from: 'MANUAL' }, { from: 'MANUAL' }, 'LEVEL'])
    expect(sourcesOf({ ...BUILT, stop_price_scaled: 417_810 }, SOURCES).stop?.from).toBe('STOP')
  })

  it('gives an empty field no label, and a field the derivation left empty «دستی» once he fills it', () => {
    const empty = sourcesOf({ ...BUILT, target_price_scaled: null, volume_lots_hundredths: null }, SOURCES)
    expect([empty.target, empty.lots]).toEqual([null, null])
    const typed = sourcesOf({ ...BUILT, target_price_scaled: 416_000 }, { ...SOURCES, target: null })
    expect(typed.target).toEqual({ from: 'MANUAL' })
  })

  it('labels no lots the panel did not size — the form’s own Risk % sized them, as on any plan', () => {
    expect(sourcesOf(BUILT, { ...SOURCES, lots_hundredths: null }).lots).toBeNull()
  })
})

describe('entryFarOf — «ورود دور از سطح پلن»', () => {
  it('is quiet up to K × ATR and warns beyond it, naming the distance in ATR', () => {
    expect(entryFarOf(417_660 - 75, SOURCES, 50)).toBeNull() // exactly 0.50 × 1.50
    expect(entryFarOf(417_660 - 76, SOURCES, 50)).toEqual({ atr_multiple_hundredths: 50 })
    expect(entryFarOf(417_660 + 210, SOURCES, 50)).toEqual({ atr_multiple_hundredths: 140 })
  })

  it('says nothing it cannot judge: no entry, a hand-typed plan, no level, no ATR', () => {
    expect(entryFarOf(null, SOURCES, 50)).toBeNull()
    expect(entryFarOf(400_000, null, 50)).toBeNull()
    expect(entryFarOf(400_000, { ...SOURCES, level: null, structure_scaled: null, stop: null, target: null }, 50)).toBeNull()
    expect(entryFarOf(400_000, { ...SOURCES, atr_scaled: null, stop: null }, 50)).toBeNull()
  })
})

describe('rulesOf — by setup type', () => {
  it.each([
    ['BLSH', { invalidation_kind: 'M5_CLOSE_BEYOND', at_1r_action: 'BREAKEVEN', leg2_condition: 'NONE' }],
    ['TREND', { invalidation_kind: 'M5_CLOSE_BEYOND', at_1r_action: 'BREAKEVEN', leg2_condition: 'FRESH_M5_SIGNAL' }],
    ['SP2L', { invalidation_kind: 'TRADES_BEYOND', at_1r_action: 'PARTIAL_BREAKEVEN', leg2_condition: 'NONE' }],
  ] as const)('%s', (family, rules) => {
    expect(rulesOf(family, 417_660, 1_170)).toEqual({ ...rules, invalidation_level_scaled: 417_660, exit_by_minute: 1_170 })
  })

  it('has no invalidation without a structure, and no exit time when R7 is unset', () => {
    expect(rulesOf('TREND', null, null)).toEqual({ invalidation_kind: null, invalidation_level_scaled: null, at_1r_action: 'BREAKEVEN', leg2_condition: 'FRESH_M5_SIGNAL', exit_by_minute: null })
  })
})
