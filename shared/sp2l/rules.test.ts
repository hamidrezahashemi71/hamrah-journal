import { describe, expect, it } from 'vitest'

import { brokerDayOfUnix, brokerDayStart } from '../broker-day.ts'
import { m5FromM1, M1_SECONDS, type OhlcBar } from './bars.ts'
import { contextDueAt, contextReadWindow, proposeContext } from './context-proposal.ts'
import { detectSp2l } from './detect.ts'
import { readOctoberBars } from './fixtures/read-fixtures.ts'

/**
 * **RESEARCH_RULES R3 and R4, on his October file** (SIG-A, D-853; binding — owner's inputs 2026-10-31).
 *
 * R3, no constant in price units: every threshold is a ratio of the bars' own measures, so gold at twice the price, or
 * a thousand dollars higher, must give the same signals on the same minutes and the same labels — the levels moved with
 * the prices. A constant in price units (a "$1.50 minimum range") would select different bars at a different price.
 *
 * R4, a bar is used only once closed — and the result depends on which bar is which: the same prices, shifted by one
 * bar against their minutes, give a different result. (The closed-bar edges themselves are in `detect.test.ts` and
 * `context-proposal.test.ts`.)
 */

const bars = readOctoberBars()
const brokerEnd = (bars.at(-1)?.time ?? 0) + M1_SECONDS
const SHIFT = 1_000_000 // 1000.000 at the fixture's scale

const mapPrices = (source: readonly OhlcBar[], f: (price: number) => number): OhlcBar[] =>
  source.map((bar) => ({ time: bar.time, open: f(bar.open), high: f(bar.high), low: f(bar.low), close: f(bar.close) }))

function proposalsOf(source: readonly OhlcBar[]): readonly string[] {
  const starts = [...new Set(source.map((bar) => brokerDayStart(bar.time)))]
  return starts.map((start) => {
    const { from, to } = contextReadWindow(start)
    const proposal = proposeContext(m5FromM1(source.filter((bar) => bar.time >= from && bar.time <= to), contextDueAt(start)))
    return `${brokerDayOfUnix(start)} ${JSON.stringify(proposal)}`
  })
}

const hits = detectSp2l(bars, brokerEnd)
const when = (list: typeof hits): readonly string[] => list.map((hit) => `${String(hit.signal_time)} ${hit.side}`)

describe('R3 — no constant in price units', () => {
  it('finds the same signals on the same minutes with every price doubled, the levels doubled within a tick', () => {
    const doubled = detectSp2l(mapPrices(bars, (price) => 2 * price), brokerEnd)
    expect(when(doubled)).toEqual(when(hits))
    expect(doubled.map((hit) => hit.e1_scaled)).toEqual(hits.map((hit) => 2 * hit.e1_scaled))
    for (const [index, hit] of hits.entries()) {
      const twice = doubled[index]
      if (twice === undefined) throw new Error(`hit ${String(index)} is missing at twice the price`)
      expect(Math.abs(twice.sl_scaled - 2 * hit.sl_scaled)).toBeLessThanOrEqual(1)
    }
  })

  it('finds the same signals with every price 1000.000 higher, every level exactly 1000.000 higher', () => {
    const lifted = detectSp2l(mapPrices(bars, (price) => price + SHIFT), brokerEnd)
    expect(lifted).toEqual(hits.map((hit) => ({ ...hit, e1_scaled: hit.e1_scaled + SHIFT, sl_scaled: hit.sl_scaled + SHIFT, tp_scaled: hit.tp_scaled + SHIFT })))
  })

  it('proposes the same labels and figures at twice the price and 1000.000 higher', () => {
    const original = proposalsOf(bars)
    expect(proposalsOf(mapPrices(bars, (price) => 2 * price))).toEqual(original)
    expect(proposalsOf(mapPrices(bars, (price) => price + SHIFT))).toEqual(original)
  })
})

describe('R4 — shift the input by one bar and the result changes', () => {
  /** Each minute carries the prices of the bar before it. */
  const shifted = bars.slice(1).map((bar, index) => ({ ...(bars[index] as OhlcBar), time: bar.time }))

  it('gives different signals', () => {
    expect(when(detectSp2l(shifted, brokerEnd))).not.toEqual(when(hits))
  })

  it('gives different 09:30 figures', () => {
    expect(proposalsOf(shifted)).not.toEqual(proposalsOf(bars))
  })
})
