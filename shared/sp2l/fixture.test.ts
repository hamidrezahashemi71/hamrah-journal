import { describe, expect, it } from 'vitest'

import { brokerStampIso } from '../broker-clock.ts'
import { brokerDayOfUnix, brokerDayStart } from '../broker-day.ts'
import { parseDecimalToScaled } from '../price.ts'
import { m5FromM1, M1_SECONDS } from './bars.ts'
import { contextDueAt, contextReadWindow, proposalOfBars } from './context-proposal.ts'
import { detectSp2l, type Sp2lHit } from './detect.ts'
import { FILES, microOf, MICRO, PRICE_SCALE, readContexts, readOctoberBars, readReferenceHits, readTrades, sha256Of, type ReferenceHit } from './fixtures/read-fixtures.ts'

/**
 * **The fixture is the law** (SIG-A item 4; the owner's inputs and plan-mode ruling of 2026-10-31, D-854).
 *
 * His October M1 export through the journal's detector must give exactly the hits his reference rules give — all 201,
 * in order, E1 exact and SL within one tick — and every one of the 60 rows of his `_sp2l_trades.csv` must be among
 * them. (The 60 are the hits his backtest went on to TRADE: the other 141 met an open trade, an unfilled limit or the
 * −2 % day stop — trade management, not the bar pattern.) And the 09:30 context must label the 13 days as his
 * `pyramid_run.py` did. A difference is a defect in the detector, never a tuning of this file.
 */

const TICK_IN_MICRO = MICRO / PRICE_SCALE
const stamp = (brokerTime: number): string => brokerStampIso(brokerTime).replace('T', ' ')
const priceOf = (text: string): number => parseDecimalToScaled(text, PRICE_SCALE, 'price')

/** E1 is a bar's price: exact. The SL is a fourteenth: ours is rounded outward, so it lies within one tick, beyond his. */
function expectSame(ours: Sp2lHit | undefined, reference: ReferenceHit): void {
  expect(ours === undefined ? null : `${stamp(ours.signal_time)} ${ours.side}`).toBe(`${reference.signal_t} ${reference.side}`)
  if (ours === undefined) return
  expect(ours.e1_scaled).toBe(priceOf(reference.e1))
  const difference = ours.sl_scaled * TICK_IN_MICRO - microOf(reference.sl)
  expect(Math.abs(difference)).toBeLessThanOrEqual(TICK_IN_MICRO)
  expect(ours.side === 'LONG' ? difference <= 1 : difference >= -1).toBe(true) // never inside the rule's stop
}

describe('the October file — the fixture is the law (SIG-A, D-854)', () => {
  const bars = readOctoberBars()
  const hits = detectSp2l(bars, (bars.at(-1)?.time ?? 0) + M1_SECONDS)

  it('reads his files byte for byte', () => {
    expect(bars).toHaveLength(17_534)
    expect(sha256Of(FILES.bars)).toBe('8003fdec7af9e110bd901eec77f9082ad07c66811e893412bb679abe2366d23c')
    expect(sha256Of(FILES.trades)).toBe('ba6b6a8983d39b663c1dd0c82ef79cb301eac0f85954174b6a1943fb9b0c981a')
    expect(sha256Of(FILES.hits)).toBe('7a39a8e1fd6392a9c9c4aee22d8f0c59d1e28b62c1cc9a6099ea5769dc182832')
    expect(sha256Of(FILES.contexts)).toBe('828a119f1f6af5d5a2e92a8719dd4baf9e79d23d0b8b737152301b31491bdaef')
  })

  it('finds exactly the 201 hits of his rules, in order — E1 exact, SL within one tick', () => {
    const reference = readReferenceHits()
    expect(reference).toHaveLength(201)
    expect(hits).toHaveLength(201)
    reference.forEach((row, index) => { expectSame(hits[index], row) })
  })

  it('holds every one of the 60 trades of his trades file, with its E1 and SL', () => {
    const trades = readTrades()
    expect(trades).toHaveLength(60)
    const bySignal = new Map(hits.map((hit) => [`${stamp(hit.signal_time)} ${hit.side}`, hit]))
    for (const trade of trades) expectSame(bySignal.get(`${trade.signal_t} ${trade.side}`), trade)
  })

  it('derives a target on the far side of E1 from its stop, at 2R (no fixture holds one; §2)', () => {
    for (const hit of hits) {
      const [low, high] = hit.side === 'LONG' ? [hit.sl_scaled, hit.tp_scaled] : [hit.tp_scaled, hit.sl_scaled]
      expect(low < hit.e1_scaled && hit.e1_scaled < high).toBe(true)
      expect(Math.abs(Math.abs(hit.tp_scaled - hit.e1_scaled) - 2 * Math.abs(hit.e1_scaled - hit.sl_scaled))).toBeLessThanOrEqual(2)
    }
  })

  it('labels the 13 days at 09:30 as his pyramid_run.py did — the figures within its rounding', () => {
    const days = [...new Set(bars.map((bar) => brokerDayOfUnix(bar.time)))]
    const proposals = days.map((day) => {
      const start = brokerDayStart(bars.find((bar) => brokerDayOfUnix(bar.time) === day)?.time ?? 0)
      const { from, to } = contextReadWindow(start)
      return { day, proposal: proposalOfBars(m5FromM1(bars.filter((bar) => bar.time >= from && bar.time <= to), contextDueAt(start))) }
    })
    const reference = readContexts()
    expect(reference).toHaveLength(13)
    expect(proposals.map(({ day, proposal }) => `${day} ${proposal.state === 'proposed' ? proposal.label : 'unknown'}`))
      .toEqual(reference.map((row) => `${row.day} ${row.ctx === 'TR' ? 'RANGE' : row.ctx}`))
    for (const row of reference) {
      const proposal = proposals.find(({ day }) => day === row.day)?.proposal
      if (proposal?.state !== 'proposed') throw new Error(`${row.day}: no proposal`)
      // His figures are rounded half a unit of their last digit; ours are truncated by less than one unit of ours.
      const sign = row.ratio.startsWith('-') ? -1 : 1
      expect(Math.abs(proposal.ratio_bp - sign * parseDecimalToScaled(row.ratio.replace('-', ''), 10_000, 'ratio'))).toBeLessThanOrEqual(51)
      expect(Math.abs(proposal.move_atr_hundredths - parseDecimalToScaled(row.move_atr, 100, 'move'))).toBeLessThanOrEqual(6)
    }
  })
})
