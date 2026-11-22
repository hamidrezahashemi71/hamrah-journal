import { describe, expect, it } from 'vitest'

import { drawsNothing } from '../../../shared/plan-lines/input.ts'
import { ALL_LINES } from '../../../shared/schemas/plan-chart-lines.ts'
import { chartStateOf, pressedLines, shownLinesOf, type PlanChart } from './lines.ts'

/**
 * **What the chart draws of a plan, and what a press asks for** (UX-11 item 3, D-1067, D-1068) — the icon's three states
 * and the panel's switches, as data. Red-proofs, against this file alone: a press toggling the stored switch instead of
 * the line drawn — "a plan off the chart starts from none" red; a line with no price taken into the press — "keeps what
 * he set" red.
 */
const plan = (over: Partial<PlanChart> = {}): PlanChart => ({ show_on_chart: 1, entry_price_scaled: 410_705, stop_price_scaled: 410_000, target_price_scaled: 412_110, body: '', ...over })
const PREP = plan({ entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, body: 'ورود ≈ 4107.05\nاستاپ ≈ 4111.32' })

describe('what the chart draws', () => {
  it('every line the plan has while it is on; none while it is off', () => {
    expect(shownLinesOf(plan(), ALL_LINES)).toEqual(ALL_LINES)
    expect(shownLinesOf(plan({ show_on_chart: 0 }), ALL_LINES)).toEqual({ entry: false, stop: false, target: false })
    expect(shownLinesOf(plan({ target_price_scaled: null }), ALL_LINES)).toEqual({ entry: true, stop: true, target: false })
    expect(shownLinesOf(PREP, ALL_LINES)).toEqual({ entry: true, stop: true, target: false })
  })

  it('the icon: on, partly while a line the plan has is off, off with the plan’s switch', () => {
    expect(chartStateOf(plan(), ALL_LINES)).toBe('on')
    expect(chartStateOf(plan(), { entry: false, stop: true, target: true })).toBe('partly')
    expect(chartStateOf(plan({ target_price_scaled: null }), { entry: true, stop: true, target: false })).toBe('on')
    expect(chartStateOf(PREP, { entry: true, stop: false, target: true })).toBe('partly')
    expect(chartStateOf(plan({ show_on_chart: 0 }), { entry: false, stop: true, target: true })).toBe('off')
  })
})

describe('a press', () => {
  it('turns that one line off or on among the lines drawn', () => {
    expect(pressedLines(plan(), ALL_LINES, 'stop')).toEqual({ entry: true, stop: false, target: true })
    expect(pressedLines(plan(), { entry: true, stop: false, target: true }, 'stop')).toEqual(ALL_LINES)
  })

  it('on a plan off the chart starts from none: the line pressed alone', () => {
    expect(pressedLines(plan({ show_on_chart: 0 }), { entry: true, stop: false, target: true }, 'target')).toEqual({ entry: false, stop: false, target: true })
  })

  it('keeps what he set for a line the plan has no price for, so a target typed later follows his choice', () => {
    expect(pressedLines(plan({ target_price_scaled: null }), { entry: true, stop: true, target: false }, 'entry')).toEqual({ entry: false, stop: true, target: false })
    expect(pressedLines(plan({ target_price_scaled: null }), ALL_LINES, 'entry')).toEqual({ entry: false, stop: true, target: true })
  })

  it('the last line drawn, pressed off, asks for a set that draws nothing — the server then takes the plan off the chart', () => {
    const only = plan({ stop_price_scaled: null, target_price_scaled: null })
    const asked = pressedLines(only, ALL_LINES, 'entry')
    expect(asked).toEqual({ entry: false, stop: true, target: true })
    expect(drawsNothing(only, asked)).toBe(true)
    expect(drawsNothing(PREP, { entry: false, stop: false, target: true })).toBe(true)
    expect(drawsNothing(PREP, { entry: false, stop: true, target: false })).toBe(false)
  })
})
