import { describe, expect, it } from 'vitest'

import { positionChecks, thresholdsFor, type PositionFigures, type Thresholds } from './position-checks.ts'
import { plannedRrHundredths, riskForVolumeMinor, riskPctBpOf, type InstrumentSpec } from './risk.ts'

/**
 * The warnings, as a table. **Every expected value was worked by hand first** (SPEC.md §6), and the
 * working is in the row's comment — the code is then made to agree with the arithmetic, not the other
 * way round.
 *
 * Gold throughout: `price_scale` 100, $100.00 per 1.00 per lot, 0.01 step and minimum.
 */

const XAUUSD: InstrumentSpec = { price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

/** His own rules, as seeded by migration 0005. */
const HIS_RULES: Thresholds = { riskPctMaxBp: 100, rrMinHundredths: 200 }

/**
 * The figures a form would show for this position — computed by the same functions the read-out uses,
 * so a row here describes a screen that can exist. The warnings are what is under test, not these.
 */
function shown(position: {
  entry: number
  stop: number
  target: number
  volume: number
  balance: number | null
}): PositionFigures {
  const risk = riskForVolumeMinor({
    instrument: XAUUSD,
    entryScaled: position.entry,
    stopScaled: position.stop,
    volumeLotsHundredths: position.volume,
  })
  return {
    instrument: XAUUSD,
    entryScaled: position.entry,
    stopScaled: position.stop,
    riskActualPctBp: position.balance === null ? null : riskPctBpOf(risk, position.balance),
    rrHundredths: plannedRrHundredths(position.entry, position.stop, position.target),
    balanceMinor: position.balance,
  }
}

describe('positionChecks', () => {
  /**
   * **A real row from his journal**, `f91d1692…`: 4400.00 / 4399.00 / 4402.00, 0.99 lot, planned at
   * $9,978.15. Risk 1.00 × 0.99 × $100 = $99.00 = 99.22 bp → prints 0.99%. R:R 2.00 / 1.00 = 2.00.
   * Inside both of his rules, so nothing.
   */
  it('says nothing about his own 1% / 2R plan', () => {
    const figures = shown({ entry: 440_000, stop: 439_900, target: 440_200, volume: 99, balance: 997_815 })

    expect(figures.riskActualPctBp).toBe(99)
    expect(figures.rrHundredths).toBe(200)
    expect(positionChecks(figures, HIS_RULES)).toEqual({ riskOverMax: null, rrBelowMin: null })
  })

  /** Target 4401.50: reward 1.50 over a 1.00 stop = 1.50 R. 2R from 4400.00 with the stop below is 4402.00. */
  it('warns under the floor on a long, with the target that makes it', () => {
    const figures = shown({ entry: 440_000, stop: 439_900, target: 440_150, volume: 99, balance: 997_815 })

    expect(positionChecks(figures, HIS_RULES).rrBelowMin).toEqual({
      limitHundredths: 200,
      actualHundredths: 150,
      targetAtLimitScaled: 440_200,
    })
  })

  /**
   * **The suggested target must print at or above the floor** — `data-integrity-reviewer`, 11e.
   *
   * Stop 0.29 below 4400.00, floor 1.25. The exact reward is 0.29 × 1.25 = 0.3625, which is not a tick.
   * Rounded to nearest it is 0.36 → target 4400.36 → 36 × 100 / 29 = 124.1 → prints **1.24**, under the
   * floor the note says it reaches. Rounded **up** it is 0.37 → 4400.37 → 37 × 100 / 29 = 127.6 → prints 1.28.
   */
  it('suggests a target that really reaches the floor when the exact one falls between ticks', () => {
    const figures = shown({ entry: 440_000, stop: 439_971, target: 440_030, volume: 1, balance: 1_000_000 })
    const checks = positionChecks(figures, { riskPctMaxBp: null, rrMinHundredths: 125 })

    expect(checks.rrBelowMin?.targetAtLimitScaled).toBe(440_037)
    const atSuggested = shown({ entry: 440_000, stop: 439_971, target: 440_037, volume: 1, balance: 1_000_000 })
    expect(atSuggested.rrHundredths).toBeGreaterThanOrEqual(125)
  })

  /** A short: stop above at 4401.00, target 4398.50 = 1.50 R. 2R below the entry is 4398.00. */
  it('puts the suggested target on the right side of a short', () => {
    const figures = shown({ entry: 440_000, stop: 440_100, target: 439_850, volume: 99, balance: 997_815 })

    expect(positionChecks(figures, HIS_RULES).rrBelowMin?.targetAtLimitScaled).toBe(439_800)
  })

  /**
   * 1.50 lot over a 1.00 stop: $150.00 of $9,978.15 = 150.33 bp → prints 1.50%.
   * At the ceiling: budget round(100 × 997815 / 10000) = 9978 minor; volume floor(9978 × 100 × 100 /
   * (100 × 10000)) = floor(99.78) = 99 → 0.99 lot, which prints 0.99% — inside the ceiling it names.
   */
  it('warns over the ceiling, with the size that keeps it', () => {
    const figures = shown({ entry: 440_000, stop: 439_900, target: 440_200, volume: 150, balance: 997_815 })

    expect(positionChecks(figures, HIS_RULES).riskOverMax).toEqual({
      limitBp: 100,
      actualBp: 150,
      lotsAtLimitHundredths: 99,
    })
    const atSuggested = shown({ entry: 440_000, stop: 439_900, target: 440_200, volume: 99, balance: 997_815 })
    expect(atSuggested.riskActualPctBp).toBeLessThanOrEqual(100)
  })

  /** Exactly on each line is keeping the rule: 1.00 lot × 1.00 × $100 = $100.00 of $10,000.00 = 100 bp; R:R 2.00. */
  it('does not warn at exactly the limit', () => {
    const figures = shown({ entry: 440_000, stop: 439_900, target: 440_200, volume: 100, balance: 1_000_000 })

    expect(figures.riskActualPctBp).toBe(100)
    expect(positionChecks(figures, HIS_RULES)).toEqual({ riskOverMax: null, rrBelowMin: null })
  })

  /** 1.01 lot = $101.00 of $10,000.00 = 101 bp, one over. At the ceiling: floor(10000 × 10000 / 1000000) = 100. */
  it('warns one basis point over', () => {
    const figures = shown({ entry: 440_000, stop: 439_900, target: 440_200, volume: 101, balance: 1_000_000 })

    expect(positionChecks(figures, HIS_RULES).riskOverMax).toEqual({ limitBp: 100, actualBp: 101, lotsAtLimitHundredths: 100 })
  })

  /**
   * **Judged as printed.** Stop 1.51 below, target 3.01 above: 301 × 100 / 151 = 199.34 → prints 1.99, warns.
   * Target 3.02: 302 × 100 / 151 = 200.0 → prints 2.00, does not. The warning never contradicts the figure.
   */
  it('judges the rounded R:R the screen prints', () => {
    const under = shown({ entry: 440_000, stop: 439_849, target: 440_301, volume: 1, balance: 1_000_000 })
    const at = shown({ entry: 440_000, stop: 439_849, target: 440_302, volume: 1, balance: 1_000_000 })

    expect(under.rrHundredths).toBe(199)
    expect(positionChecks(under, HIS_RULES).rrBelowMin?.actualHundredths).toBe(199)
    expect(at.rrHundredths).toBe(200)
    expect(positionChecks(at, HIS_RULES).rrBelowMin).toBeNull()
  })

  /**
   * A $1,000.00 stop at 0.01 lot = $1,000.00 of $10,000.00 = 1000 bp. At the ceiling the budget is $100.00,
   * and floor(10000 × 10000 / (100000 × 10000)) = 0 < the minimum lot: no size keeps it. Warn, suggest nothing.
   */
  it('warns without a size when not even the smallest lot fits the ceiling', () => {
    const figures = shown({ entry: 440_000, stop: 340_000, target: 640_000, volume: 1, balance: 1_000_000 })

    expect(positionChecks(figures, HIS_RULES).riskOverMax).toEqual({ limitBp: 100, actualBp: 1000, lotsAtLimitHundredths: null })
  })

  /** An unknown balance has no percentage, so there is nothing to judge against a ceiling — never a zero (D-102). */
  it('has no risk warning while the balance is unknown, and still judges the R:R', () => {
    const figures = shown({ entry: 440_000, stop: 439_900, target: 440_150, volume: 500, balance: null })

    const checks = positionChecks(figures, HIS_RULES)
    expect(checks.riskOverMax).toBeNull()
    expect(checks.rrBelowMin?.actualHundredths).toBe(150)
  })

  it('says nothing for an account with no thresholds', () => {
    const figures = shown({ entry: 440_000, stop: 439_900, target: 440_110, volume: 900, balance: 1_000_000 })

    expect(positionChecks(figures, { riskPctMaxBp: null, rrMinHundredths: null })).toEqual({
      riskOverMax: null,
      rrBelowMin: null,
    })
  })

  it('says nothing about a position with no R:R or no risk to judge', () => {
    const empty: PositionFigures = {
      instrument: XAUUSD,
      entryScaled: 440_000,
      stopScaled: null,
      riskActualPctBp: null,
      rrHundredths: null,
      balanceMinor: 1_000_000,
    }

    expect(positionChecks(empty, HIS_RULES)).toEqual({ riskOverMax: null, rrBelowMin: null })
  })
})

/** RISK-FRAME-1 (D-1207): the ceiling on a symbol he framed — the smaller of its figure and the account's; the floor untouched. */
describe('thresholdsFor', () => {
  it('narrows the ceiling to the symbol’s figure, never widens it, and leaves an unframed symbol to the account', () => {
    expect(thresholdsFor(HIS_RULES, { risk_per_trade_bp: 50 })).toEqual({ riskPctMaxBp: 50, rrMinHundredths: 200 })
    expect(thresholdsFor(HIS_RULES, { risk_per_trade_bp: 150 })).toEqual(HIS_RULES)
    expect(thresholdsFor(HIS_RULES, { risk_per_trade_bp: null })).toEqual(HIS_RULES)
    expect(thresholdsFor(HIS_RULES, null)).toEqual(HIS_RULES)
    expect(thresholdsFor({ riskPctMaxBp: null, rrMinHundredths: null }, { risk_per_trade_bp: 75 })).toEqual({ riskPctMaxBp: 75, rrMinHundredths: null })
  })
})
