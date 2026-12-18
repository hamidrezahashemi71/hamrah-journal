import { describe, expect, it } from 'vitest'

import { PERCENT_STEP, stepText, type StepSpec } from './stepText.ts'

/**
 * One step of a number box, as text (UX-3 item 2). Hand-written against expected values: the boxes are text for
 * CLAUDE.md rule 1's reason, so a step is integer arithmetic on what was typed and never a float.
 */
const seconds: StepSpec = { scale: 1, step: 1, min: 1, max: 3600, start: 60 }
const percent: StepSpec = { scale: 100, step: PERCENT_STEP, min: 1, max: 10_000, start: 300 }
const ratio: StepSpec = { scale: 100, step: PERCENT_STEP, min: 100, max: null, start: 200 }
const adds: StepSpec = { scale: 1, step: 1, min: 0, max: 10, start: 2 }

describe('stepText', () => {
  it('moves a whole number by one', () => {
    expect(stepText('60', 1, seconds, 'press')).toBe('61')
    expect(stepText('60', -1, seconds, 'press')).toBe('59')
    expect(stepText('0', 1, adds, 'wheel')).toBe('1')
  })

  it('moves a percentage by a quarter, at two decimals, however it was typed', () => {
    expect(stepText('1.00', 1, percent, 'press')).toBe('1.25')
    expect(stepText('1', 1, percent, 'press')).toBe('1.25')
    expect(stepText('2.5', -1, percent, 'wheel')).toBe('2.25')
    expect(stepText(' 1.10 ', 1, percent, 'press')).toBe('1.35')
    expect(stepText('1.000', 1, percent, 'press')).toBe('1.25') // trailing zeros carry no value (D-1212)
    // The save's own parser reads a decimal comma, so the step does too.
    expect(stepText('1,5', 1, percent, 'press')).toBe('1.75')
  })

  /** 0.1 + 0.2 is the float that is not 0.3; forty quarter-steps from 0.10 must be exactly 10.10. */
  it('does not drift over many steps', () => {
    let text = '0.10'
    for (let presses = 0; presses < 40; presses += 1) text = stepText(text, 1, percent, 'press')
    expect(text).toBe('10.10')
    for (let presses = 0; presses < 40; presses += 1) text = stepText(text, -1, percent, 'press')
    expect(text).toBe('0.10')
  })

  it('stops at the least and at the most', () => {
    expect(stepText('1', -1, seconds, 'press')).toBe('1')
    expect(stepText('3600', 1, seconds, 'press')).toBe('3600')
    expect(stepText('0.10', -1, percent, 'press')).toBe('0.01')
    expect(stepText('99.90', 1, percent, 'press')).toBe('100.00')
    expect(stepText('0', -1, adds, 'press')).toBe('0')
    expect(stepText('1.00', -1, ratio, 'press')).toBe('1.00')
  })

  it('has no most when the box has none', () => {
    expect(stepText('250.00', 1, ratio, 'press')).toBe('250.25')
  })

  it('brings a value outside the range back to its nearer end', () => {
    expect(stepText('5000', 1, seconds, 'press')).toBe('3600')
    expect(stepText('0', -1, seconds, 'press')).toBe('1')
  })

  /** An empty box is "this rule is off". A press is a decision to set it; a wheel passing over a focused box is not. */
  it('starts an empty box from its usual value on a press, and leaves it empty under the wheel', () => {
    expect(stepText('', 1, seconds, 'press')).toBe('60')
    expect(stepText('  ', -1, percent, 'press')).toBe('3.00')
    expect(stepText('', 1, adds, 'press')).toBe('2')
    expect(stepText('', 1, seconds, 'wheel')).toBe('')
    expect(stepText('', -1, percent, 'wheel')).toBe('')
  })

  it('leaves alone what it cannot read — the save refuses it, with its own sentence', () => {
    for (const text of ['abc', '1.005', '-1', '1e3', '12:30']) {
      expect(stepText(text, 1, percent, 'press')).toBe(text)
      expect(stepText(text, -1, percent, 'wheel')).toBe(text)
    }
    expect(stepText('1.5', 1, seconds, 'press')).toBe('1.5')
  })
})
