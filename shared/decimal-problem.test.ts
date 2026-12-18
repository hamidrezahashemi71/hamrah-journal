import { describe, expect, it } from 'vitest'

import { decimalProblem } from './price.ts'

/**
 * **What is wrong with a decimal a person typed, as a fact rather than a sentence** (12b-2, D-164).
 *
 * `parseDecimalToScaled` has always known the three ways a typed number fails — it is not a number, it
 * has more decimals than the scale holds, or it is too large to hold exactly — but it only ever *said* so,
 * in English. The Farsi refusals need the fact, and reading it back out of an English message would make
 * the wording a contract. So the parser now asks this, and says its own sentence; the client asks it too,
 * and says the Farsi one.
 *
 * Its own file, written before the function existed, so `price.test.ts` — which pins the parser's English
 * messages — is untouched and proves the rewrite changed nothing it said.
 */
describe('decimalProblem', () => {
  it('finds nothing wrong with a number the scale holds', () => {
    expect(decimalProblem('4394.12', 100)).toBeNull()
    expect(decimalProblem('4394', 100)).toBeNull()
    expect(decimalProblem('  4394.1 ', 100)).toBeNull()
  })

  /**
   * Empty is not a number, exactly as the parser has always thrown for it. Whether an empty *box* is a refusal
   * or simply a value he does not have is the caller's question — `explainPrice` answers "nothing" before it
   * ever asks this — and answering it here would change what `parseDecimalToScaled` throws.
   */
  it('names a box that is not a number, the empty string included', () => {
    expect(decimalProblem('44o8', 100)).toEqual({ problem: 'notNumber', decimals: 2 })
    expect(decimalProblem('-5', 100)).toEqual({ problem: 'notNumber', decimals: 2 })
    expect(decimalProblem('', 100)).toEqual({ problem: 'notNumber', decimals: 2 })
  })

  it('names more decimals than the scale holds, and how many it does hold', () => {
    expect(decimalProblem('4408.253', 100)).toEqual({ problem: 'tooPrecise', decimals: 2 })
    expect(decimalProblem('1.123456', 100000)).toEqual({ problem: 'tooPrecise', decimals: 5 })
  })

  /** His rule of 2026-12-17 (FAST-PLAN-1, D-1212): zeros beyond the scale carry no value; any other digit there does. */
  it('trailing zeros beyond the scale are no problem; a non-zero digit among them is', () => {
    expect(decimalProblem('6942.60', 10)).toBeNull()
    expect(decimalProblem('4394.12000', 100)).toBeNull()
    expect(decimalProblem('6942.0', 1)).toBeNull()
    expect(decimalProblem('6942.65', 10)).toEqual({ problem: 'tooPrecise', decimals: 1 })
    expect(decimalProblem('6942.605', 10)).toEqual({ problem: 'tooPrecise', decimals: 1 })
    expect(decimalProblem('6942.5', 1)).toEqual({ problem: 'tooPrecise', decimals: 0 })
  })

  /** `4,100` read as 4.10 is a thousand times too small, and said nothing (`data-integrity-reviewer`, 2026-12-18). */
  it('a comma with more digits than the scale is refused, zeros or not: it may be a thousands mark', () => {
    for (const [typed, scale, decimals] of [['4,100', 100, 2], ['3,640', 100, 2], ['7,000', 10, 1], ['45,000', 1, 0], ['6942,60', 10, 1], ['0,040', 100, 2]] as const) {
      expect(decimalProblem(typed, scale), typed).toEqual({ problem: 'tooPrecise', decimals })
    }
    expect(decimalProblem('4100,50', 100)).toBeNull() // a decimal comma at the scale's own digits reads, as it always did
  })

  it('names a number too large to hold exactly', () => {
    expect(decimalProblem('99999999999999999', 100)).toEqual({ problem: 'tooLarge', decimals: 2 })
  })
})
