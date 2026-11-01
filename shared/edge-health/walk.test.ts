import { describe, expect, it } from 'vitest'

import type { OhlcBar } from '../sp2l/bars.ts'
import { bar, calm, clock, LEVELS, mirror, P, setup } from './fixtures/synthetic-day.ts'
import { legNetMinor, walkHit, type Walk, type WalkLevels } from './walk.ts'

/**
 * **One hit's walk at its edges** (SIG-C, D-886) — what `pyramid_run.py`'s inner loop does on bars his files may never
 * show: the sixth wait bar and the seventh, a close beyond the stop before the fill, the stop and the target on one bar,
 * the add and the target on one bar, the break-even, 23:50, the next day, and the bars running out.
 */

const DAY = '2026-10-14'
const at = (hhmm: string): number => clock(DAY, hhmm)
const LONG: WalkLevels = { side: 'LONG', e1_scaled: LEVELS.e1, sl_scaled: LEVELS.sl, tp_scaled: LEVELS.tp }
const SHORT: WalkLevels = { side: 'SHORT', e1_scaled: 2 * P - LEVELS.e1, sl_scaled: 2 * P - LEVELS.sl, tp_scaled: 2 * P - LEVELS.tp }

/** Calm bars to 10:30, the setup, then `path` from 10:32 on. The signal bar's row is 60. */
function day(path: readonly OhlcBar[]): OhlcBar[] {
  return [...calm(at('09:30'), at('10:30')), ...setup(at('10:30')), ...path]
}
const SIGNAL = 60
const above = (time: number): OhlcBar => bar(time, P + 900, P + 1100, P + 1000) // waiting above E1, never reaching it
const minutes = (walk: Walk, bars: readonly OhlcBar[]): unknown => walk.state !== 'done' ? walk.state : {
  fill: bars[walk.fill]?.time, exit_time: bars[walk.exit]?.time, outcome: walk.outcome, exit: walk.exit_scaled,
  leg2: walk.leg2 === null ? null : { at: bars[walk.leg2.at]?.time, entry: walk.leg2.entry_scaled, exit: walk.leg2.exit_scaled },
}

describe('the fill: an E1 limit on the six bars after the key', () => {
  it('fills on the sixth wait bar, never the seventh', () => {
    const waits = (count: number): OhlcBar[] => Array.from({ length: count }, (_, index) => above(at('10:32') + index * 60))
    const sixth = day([...waits(5), bar(at('10:37'), LEVELS.e1, P + 900, P + 800), bar(at('10:38'), LEVELS.tp, LEVELS.tp + 100, LEVELS.tp)])
    expect(walkHit(sixth, SIGNAL, LONG, true).state).toBe('done')
    const seventh = day([...waits(6), bar(at('10:38'), LEVELS.e1, P + 900, P + 800)])
    expect(walkHit(seventh, SIGNAL, LONG, true)).toEqual({ state: 'unfilled' })
  })

  it('tests the fill before the script\'s "close beyond the stop" cancel — so a bar closing beyond the stop fills and is stopped', () => {
    // A bar that closes beyond the stop has its low there too, below E1: it reaches E1 first. The script's cancel line
    // cannot fire on a whole bar (kept as it is written — D-886); this is what such a bar does.
    const through = day([bar(at('10:32'), LEVELS.sl - 100, P + 900, LEVELS.sl - 1, P + 900), bar(at('10:33'), LEVELS.e1, P + 900, P + 800)])
    expect(minutes(walkHit(through, SIGNAL, LONG, true), through)).toMatchObject({ fill: at('10:32'), exit_time: at('10:32'), outcome: 'STOP', exit: LEVELS.sl })
  })

  it('ends its wait at a bar of another day', () => {
    const late = [...calm(at('23:20'), at('23:58')), ...setup(at('23:58')), bar(clock('2026-10-15', '01:00'), LEVELS.e1, P + 900, P + 800)]
    expect(walkHit(late, 38, LONG, true)).toEqual({ state: 'unfilled' })
  })
})

describe('the walk: the stop first, then the add, then the target', () => {
  const filled = (rest: readonly OhlcBar[]): OhlcBar[] => day([bar(at('10:32'), LEVELS.e1, P + 900, P + 800), ...rest])

  it('takes the stop when one bar holds both the stop and the target', () => {
    const bars = filled([bar(at('10:33'), LEVELS.sl, LEVELS.tp, P)])
    expect(minutes(walkHit(bars, SIGNAL, LONG, true), bars)).toEqual({ fill: at('10:32'), exit_time: at('10:33'), exit: LEVELS.sl, outcome: 'STOP', leg2: null })
  })

  it('adds at +1R and reaches the target on that same bar — both legs at the target', () => {
    const bars = filled([bar(at('10:33'), P + 900, LEVELS.tp, LEVELS.tp)])
    expect(minutes(walkHit(bars, SIGNAL, LONG, true), bars)).toMatchObject({ outcome: 'TARGET', exit: LEVELS.tp, leg2: { at: at('10:33'), entry: LEVELS.add, exit: LEVELS.tp } })
  })

  it('moves leg 1 to E1 once added: back at E1 is BE, leg 2 stopped there', () => {
    const bars = filled([bar(at('10:33'), P + 900, LEVELS.add, LEVELS.add - 100), bar(at('10:34'), LEVELS.e1, P + 2000, P + 700)])
    expect(minutes(walkHit(bars, SIGNAL, LONG, true), bars)).toMatchObject({ outcome: 'BE', exit: LEVELS.e1, leg2: { entry: LEVELS.add, exit: LEVELS.e1 } })
  })

  it('never adds when leg 2 has no lots — leg 1 keeps its stop', () => {
    const bars = filled([bar(at('10:33'), P + 900, LEVELS.add, LEVELS.add - 100), bar(at('10:34'), LEVELS.e1, P + 2000, P + 700), bar(at('10:35'), LEVELS.sl, P + 700, P)])
    expect(minutes(walkHit(bars, SIGNAL, LONG, false), bars)).toMatchObject({ outcome: 'STOP', exit: LEVELS.sl, leg2: null })
  })

  it('is flat at the first bar at or after 23:50, at its open; and at the next day\'s first bar, at its open', () => {
    const night = filled([...calm(at('10:33'), at('23:50'), P + 900), bar(at('23:50'), P + 850, P + 950, P + 900, P + 880)])
    expect(minutes(walkHit(night, SIGNAL, LONG, true), night)).toMatchObject({ exit: P + 880, outcome: 'TIME' })
    const early = filled([...calm(at('10:33'), at('23:40'), P + 900), bar(clock('2026-10-15', '01:00'), P + 850, P + 950, P + 900, P + 870)])
    expect(minutes(walkHit(early, SIGNAL, LONG, true), early)).toMatchObject({ exit: P + 870, outcome: 'TIME' })
  })

  it('leaves a trade the bars end inside unfinished — the reference does not take it', () => {
    expect(walkHit(filled([above(at('10:33'))]), SIGNAL, LONG, true)).toEqual({ state: 'unfinished' })
  })

  it('walks the mirrored SHORT the same way', () => {
    const bars = filled([bar(at('10:33'), P + 900, LEVELS.tp, LEVELS.tp)]).map((one, index) => index >= SIGNAL - 1 ? mirror(one) : one)
    expect(minutes(walkHit(bars, SIGNAL, SHORT, true), bars)).toMatchObject({ outcome: 'TARGET', exit: 2 * P - LEVELS.tp, leg2: { entry: 2 * P - LEVELS.add } })
  })
})

describe('a leg\'s money — the script\'s pnl() in whole numbers', () => {
  const XAUUSD = { price_scale: 1000, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }
  it('is the move × lots × contract, less the spread and the commission at the lots', () => {
    // +10.000 × 0.10 × $100 = $100.00; spread 0.30 × 0.10 × $100 = $3.00; commission 6.30 × 0.10 = $0.63.
    expect(legNetMinor({ instrument: XAUUSD, side: 'LONG', entry_scaled: 4_000_000, exit_scaled: 4_010_000, lots_hundredths: 10, spread: { num: 3000, den: 10 } })).toBe(10_000 - 300 - 63)
    expect(legNetMinor({ instrument: XAUUSD, side: 'SHORT', entry_scaled: 4_000_000, exit_scaled: 4_010_000, lots_hundredths: 10, spread: { num: 300, den: 1 } })).toBe(-10_000 - 300 - 63)
  })

  it('rounds once, half away from zero: 0.05 lot\'s commission alone is −31.5 → −32', () => {
    expect(legNetMinor({ instrument: XAUUSD, side: 'LONG', entry_scaled: 4_000_000, exit_scaled: 4_000_000, lots_hundredths: 5, spread: { num: 0, den: 1 } })).toBe(-32)
    expect(legNetMinor({ instrument: XAUUSD, side: 'LONG', entry_scaled: 4_000_000, exit_scaled: 4_000_000, lots_hundredths: 1, spread: { num: 0, den: 1 } })).toBe(-6)
    // +0.005 at 0.01 lot is 0.5 of a cent, its commission 6.3: −5.8 together → −6; each part rounded alone would say −5.
    expect(legNetMinor({ instrument: XAUUSD, side: 'LONG', entry_scaled: 4_000_000, exit_scaled: 4_000_005, lots_hundredths: 1, spread: { num: 0, den: 1 } })).toBe(-6)
  })
})
