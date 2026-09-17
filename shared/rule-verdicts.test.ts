import { describe, expect, it } from 'vitest'

import { positionChecks, ruleVerdicts, type PositionFigures, type Thresholds } from './position-checks.ts'
import { plannedRrHundredths, riskForVolumeMinor, riskPctBpOf, type InstrumentSpec } from './risk.ts'

/**
 * **Within, broken, or not checked — three answers, never one `null` for two of them** (14f, D-220).
 *
 * Every expected value is worked by hand in the row's comment, as in `position-checks.test.ts` (SPEC.md §6).
 * Gold throughout: `price_scale` 100, $100.00 per 1.00 per lot, 0.01 step and minimum.
 */

const XAUUSD: InstrumentSpec = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
const HIS_RULES: Thresholds = { riskPctMaxBp: 100, rrMinHundredths: 200 }
const NO_RULES: Thresholds = { riskPctMaxBp: null, rrMinHundredths: null }

/** The figures a form shows. `target` or `volume` null is a box left empty, and the figure it feeds is then absent. */
function shown(position: {
  entry: number | null
  stop: number | null
  target: number | null
  volume: number | null
  balance: number | null
}): PositionFigures {
  const { entry, stop, target, volume, balance } = position
  const priced = entry !== null && stop !== null
  const risk =
    priced && volume !== null
      ? riskForVolumeMinor({ instrument: XAUUSD, entryScaled: entry, stopScaled: stop, volumeLotsHundredths: volume })
      : null
  return {
    instrument: XAUUSD,
    entryScaled: entry,
    stopScaled: stop,
    riskActualPctBp: risk === null || balance === null ? null : riskPctBpOf(risk, balance),
    rrHundredths: priced && target !== null ? plannedRrHundredths(entry, stop, target) : null,
    balanceMinor: balance,
  }
}

const NO_PRICES: PositionFigures = {
  instrument: XAUUSD,
  entryScaled: null,
  stopScaled: null,
  riskActualPctBp: null,
  rrHundredths: null,
  balanceMinor: 1_000_000,
}

/** 4400.00 / 4399.00 on $10,000.00: 1.00 lot risks $100.00 = 100 bp, and a 4402.00 target is 2.00 R. */
const AT_HIS_LIMITS = { entry: 440_000, stop: 439_900, target: 440_200, volume: 100, balance: 1_000_000 }

describe('ruleVerdicts', () => {
  /** Exactly on each line is keeping the rule, and says so with both numbers. */
  it('names a figure on the limit as within, with the figure and the limit', () => {
    expect(ruleVerdicts(shown(AT_HIS_LIMITS), HIS_RULES)).toEqual({
      risk: { state: 'within', limit: 100, actual: 100 },
      rr: { state: 'within', limit: 200, actual: 200 },
    })
  })

  /** 0.50 lot = $50.00 = 50 bp; target 4403.00 = 3.00 R. Inside both, by a margin. */
  it('names a figure inside the limit as within', () => {
    const verdicts = ruleVerdicts(shown({ ...AT_HIS_LIMITS, target: 440_300, volume: 50 }), HIS_RULES)

    expect(verdicts.risk).toEqual({ state: 'within', limit: 100, actual: 50 })
    expect(verdicts.rr).toEqual({ state: 'within', limit: 200, actual: 300 })
  })

  /**
   * **The case the whole session is about.** No target: there is no R:R, so the floor was not checked — and
   * that must not read as a pass. The risk is still judged: 100 bp against 100, within.
   */
  it('says a plan with no target was not checked against the floor, rather than within it', () => {
    const verdicts = ruleVerdicts(shown({ ...AT_HIS_LIMITS, target: null }), HIS_RULES)

    expect(verdicts.rr).toEqual({ state: 'unchecked', missing: 'no-target' })
    expect(verdicts.risk).toEqual({ state: 'within', limit: 100, actual: 100 })
  })

  /** A cleared threshold: the figure exists, and nothing was measured against it. */
  it('says an account with no ceiling and no floor was not checked, rather than within', () => {
    expect(ruleVerdicts(shown(AT_HIS_LIMITS), NO_RULES)).toEqual({
      risk: { state: 'unchecked', missing: 'no-ceiling' },
      rr: { state: 'unchecked', missing: 'no-floor' },
    })
  })

  /** Only one cleared: the other rule is still judged. */
  it('checks the rule that is set when only the other is cleared', () => {
    const verdicts = ruleVerdicts(shown(AT_HIS_LIMITS), { riskPctMaxBp: null, rrMinHundredths: 200 })

    expect(verdicts.risk).toEqual({ state: 'unchecked', missing: 'no-ceiling' })
    expect(verdicts.rr).toEqual({ state: 'within', limit: 200, actual: 200 })
  })

  /** A cleared threshold and no target together: the missing rule is the first thing to say. */
  it('names the missing floor before the missing target', () => {
    expect(ruleVerdicts(shown({ ...AT_HIS_LIMITS, target: null }), NO_RULES).rr).toEqual({
      state: 'unchecked',
      missing: 'no-floor',
    })
  })

  /** No stop yet: neither rule has anything to measure, whatever the account holds. */
  it('says there is no position before anything else', () => {
    const empty = shown({ entry: 440_000, stop: null, target: null, volume: null, balance: 1_000_000 })

    expect(ruleVerdicts(empty, HIS_RULES)).toEqual({
      risk: { state: 'unchecked', missing: 'no-position' },
      rr: { state: 'unchecked', missing: 'no-position' },
    })
    expect(ruleVerdicts(empty, NO_RULES)).toEqual({
      risk: { state: 'unchecked', missing: 'no-position' },
      rr: { state: 'unchecked', missing: 'no-position' },
    })
  })

  /** A stop on the entry is no position either: no distance, so no risk and no R:R (the read-out's `noStop`). */
  it('treats a stop at the entry as no position', () => {
    const flat = shown({ entry: 440_000, stop: 440_000, target: 440_200, volume: 100, balance: 1_000_000 })

    expect(ruleVerdicts(flat, HIS_RULES)).toEqual({
      risk: { state: 'unchecked', missing: 'no-position' },
      rr: { state: 'unchecked', missing: 'no-position' },
    })
  })

  /** An unknown balance has no percentage (D-102): the ceiling is not checked, and it says why. */
  it('says the ceiling was not checked while the balance is unknown', () => {
    const verdicts = ruleVerdicts(shown({ ...AT_HIS_LIMITS, balance: null }), HIS_RULES)

    expect(verdicts.risk).toEqual({ state: 'unchecked', missing: 'no-balance' })
    expect(verdicts.rr).toEqual({ state: 'within', limit: 200, actual: 200 })
  })

  /** A position with no size yet has no risk figure to judge. */
  it('says the ceiling was not checked while there is no size', () => {
    expect(ruleVerdicts(shown({ ...AT_HIS_LIMITS, volume: null }), HIS_RULES).risk).toEqual({
      state: 'unchecked',
      missing: 'no-size',
    })
  })

  /**
   * **A broken rule is never hidden by a missing position.** No form builds these figures, but before 14f they
   * warned, and they still must; the same figures inside the limits are not a pass.
   */
  it('reports a figure over its limit even without prices, and never passes one', () => {
    expect(ruleVerdicts({ ...NO_PRICES, riskActualPctBp: 150, rrHundredths: 150 }, HIS_RULES)).toEqual({
      risk: { state: 'broken', finding: { limitBp: 100, actualBp: 150, lotsAtLimitHundredths: null } },
      rr: { state: 'broken', finding: { limitHundredths: 200, actualHundredths: 150, targetAtLimitScaled: null } },
    })
    expect(ruleVerdicts({ ...NO_PRICES, riskActualPctBp: 50, rrHundredths: 300 }, HIS_RULES)).toEqual({
      risk: { state: 'unchecked', missing: 'no-position' },
      rr: { state: 'unchecked', missing: 'no-position' },
    })
  })

  /** 1.50 lot = 150 bp over 100; target 4401.50 = 1.50 R under 200. Broken carries the same finding as before. */
  it('names a broken rule with the finding positionChecks has always carried', () => {
    const figures = shown({ ...AT_HIS_LIMITS, target: 440_150, volume: 150 })
    const verdicts = ruleVerdicts(figures, HIS_RULES)

    expect(verdicts.risk).toEqual({
      state: 'broken',
      finding: { limitBp: 100, actualBp: 150, lotsAtLimitHundredths: 100 },
    })
    expect(verdicts.rr).toEqual({
      state: 'broken',
      finding: { limitHundredths: 200, actualHundredths: 150, targetAtLimitScaled: 440_200 },
    })
  })
})

/**
 * **`positionChecks` is the "is it broken?" projection of the verdicts** — the two cannot disagree, because
 * one is computed from the other. Walked over every row shape above.
 */
describe('positionChecks and ruleVerdicts', () => {
  const cases: readonly [string, PositionFigures, Thresholds][] = [
    ['at the limits', shown(AT_HIS_LIMITS), HIS_RULES],
    ['over both', shown({ ...AT_HIS_LIMITS, target: 440_150, volume: 150 }), HIS_RULES],
    ['no target', shown({ ...AT_HIS_LIMITS, target: null }), HIS_RULES],
    ['no rules', shown({ ...AT_HIS_LIMITS, target: 440_150, volume: 150 }), NO_RULES],
    ['no balance', shown({ ...AT_HIS_LIMITS, balance: null, volume: 900 }), HIS_RULES],
    ['no stop', shown({ ...AT_HIS_LIMITS, stop: null }), HIS_RULES],
    // Figures no form produces — over both limits with no prices — so the equivalence holds for every input,
    // not only the ones today's callers happen to build (`data-integrity-reviewer`, 14f).
    ['figures with no prices', { ...NO_PRICES, riskActualPctBp: 150, rrHundredths: 150 }, HIS_RULES],
    ['figures with no prices, within', { ...NO_PRICES, riskActualPctBp: 50, rrHundredths: 300 }, HIS_RULES],
  ]

  it.each(cases)('agree on %s', (_name, figures, thresholds) => {
    const { risk, rr } = ruleVerdicts(figures, thresholds)
    expect(positionChecks(figures, thresholds)).toEqual({
      riskOverMax: risk.state === 'broken' ? risk.finding : null,
      rrBelowMin: rr.state === 'broken' ? rr.finding : null,
    })
  })
})
