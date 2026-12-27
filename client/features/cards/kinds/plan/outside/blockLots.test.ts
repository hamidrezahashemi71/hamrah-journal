import { describe, expect, it } from 'vitest'

import { lotsRule } from '../../../../../../shared/plan-outside/lots-rule.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { planRiskDefault, riskDefaultOf } from '../../../risk/defaultRisk.ts'
import type { CardSeed } from '../../types.ts'
import { journalLots, openedOnBlock, standingDefault, stepOf } from './blockLots.ts'

/**
 * R3 on the plan form (SCAN-2, D-1267): what a block's form opens with, and what its size does until he touches it. Red-proofs,
 * this file alone: the block's lots applied above the journal's; a ceiling lost lifting the size.
 */
const GOLD = { symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 } as Instrument
const TODAY = riskDefaultOf(null, null)
const SIZED = planRiskDefault(TODAY, { state: 'SIZED', money_minor: 5_000 }, 'XAUUSD', 1_000_000)
const NO_PLAN = planRiskDefault(TODAY, { state: 'NO_PLAN', money_minor: null }, 'XAUUSD', 1_000_000)
const PRICES = { direction: 'SHORT', entryScaled: 361_100, stopScaled: 361_600 } as const

const seed = (over: Partial<CardSeed> = {}): CardSeed => ({
  symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 361_100, stop_price_scaled: 361_600, target_price_scaled: 360_600, target2_price_scaled: null,
  outsideTerms: { lots: { total: 6, first: null }, expiryDay: null, brokerOffsetSeconds: null }, ...over,
})

describe('the journal’s own size', () => {
  it('is the ceiling’s lots, the default’s with no ceiling, and none under «پلن تازه نه», with no stop, or with no balance', () => {
    const ten = journalLots(SIZED, PRICES, GOLD, 1_000_000)
    expect(ten).toBe(10)
    expect(journalLots(TODAY, PRICES, GOLD, 1_000_000)).toBe(20)
    expect(journalLots(NO_PLAN, PRICES, GOLD, 1_000_000)).toBeNull()
    expect(journalLots(SIZED, { ...PRICES, stopScaled: null }, GOLD, 1_000_000)).toBeNull()
    expect(journalLots(SIZED, PRICES, GOLD, null)).toBeNull()
  })
})

/** A ceiling that sizes this plan (a 5.00 stop, $500 a lot) at so many lots. */
const ceilingOf = (hundredths: number) => planRiskDefault(TODAY, { state: 'SIZED', money_minor: hundredths * 500 }, 'XAUUSD', 1_000_000)
const opened = (from: CardSeed | undefined, at: Parameters<typeof openedOnBlock>[2]) => openedOnBlock(from, GOLD, at, 1_000_000)

describe('what the form opens with', () => {
  const forty = { outsideTerms: { lots: { total: 40, first: null }, expiryDay: null, brokerOffsetSeconds: null } }

  it('the block’s lots when they are the lower; the ceiling’s, left to the form, when they are not', () => {
    expect(opened(seed(), ceilingOf(10)).seed).toMatchObject({ volume_lots_hundredths: 6 })
    expect(opened(seed(forty), ceilingOf(10)).seed).not.toHaveProperty('volume_lots_hundredths')
    expect(opened(seed(), NO_PLAN).seed).not.toHaveProperty('volume_lots_hundredths')
  })

  it('with no ceiling read the form fills no lots by itself: the journal’s own go in, never the block’s higher ones', () => {
    expect(opened(seed(forty), TODAY).seed).toMatchObject({ volume_lots_hundredths: 20 })
    expect(opened(seed({ outsideTerms: { lots: null, expiryDay: null, brokerOffsetSeconds: null } }), TODAY).seed).toMatchObject({ volume_lots_hundredths: 20 })
    expect(opened(seed(), TODAY).seed).toMatchObject({ volume_lots_hundredths: 6 })
  })

  it('both halves lowered together, or one target when they are too small for two', () => {
    const two = { target2_price_scaled: 360_100, outsideTerms: { lots: { total: 20, first: 14 }, expiryDay: null, brokerOffsetSeconds: null } }
    expect(opened(seed(two), ceilingOf(10))).toMatchObject({ parts: { target2_price_scaled: 360_100, part1_lots_hundredths: 7, volume_lots_hundredths: 10 }, oneTarget: false })
    expect(opened(seed(two), ceilingOf(1))).toMatchObject({ parts: { part1_lots_hundredths: null, volume_lots_hundredths: 1 }, oneTarget: true })
    // No size at all («پلن تازه نه»): both targets stand, and the lots are his to write.
    expect(opened(seed(two), NO_PLAN)).toMatchObject({ parts: { part1_lots_hundredths: null, volume_lots_hundredths: null }, oneTarget: false })
  })

  it('leaves any other seed as it is', () => {
    const plain: CardSeed = { symbol: 'XAUUSD', volume_lots_hundredths: 9 }
    expect(opened(plain, TODAY)).toEqual({ seed: plain, parts: undefined, oneTarget: false })
    expect(opened(undefined, TODAY).seed).toBeUndefined()
  })
})

describe('until he touches the size', () => {
  const now = { proposes: true, atDefault: false, canFollow: true, lots: 6 }
  const answer = (journal: number | null, block = 6) => lotsRule({ total: block, first: null }, journal, GOLD, false)

  it('stays where the rule has it, and moves in one step when the rule’s answer moves', () => {
    expect(stepOf(answer(10), now)).toEqual({ to: 'STAY' })
    expect(stepOf(answer(10), { ...now, lots: 9 })).toEqual({ to: 'LOTS', lots: 6 })
    expect(stepOf(answer(4), now)).toEqual({ to: 'JOURNAL' })
    expect(stepOf(answer(4), { ...now, atDefault: true, lots: 4 })).toEqual({ to: 'STAY' })
    expect(stepOf(answer(4), { ...now, canFollow: false })).toEqual({ to: 'LOTS', lots: 4 })
    expect(stepOf(answer(4), { ...now, canFollow: false, lots: 4 })).toEqual({ to: 'STAY' })
  })

  it('stays while there is no price to size by, and empties once the ceiling says no new plan', () => {
    expect(stepOf(answer(null), now)).toEqual({ to: 'STAY' })
    expect(stepOf(answer(null), { ...now, proposes: false })).toEqual({ to: 'JOURNAL' })
    expect(stepOf(answer(null), { ...now, proposes: false, atDefault: true, lots: null })).toEqual({ to: 'STAY' })
  })

  it('a ceiling that can no longer be read never lifts it; another symbol’s default is that symbol’s', () => {
    const lost = planRiskDefault(TODAY, null, 'XAUUSD', 1_000_000)
    expect(standingDefault(SIZED, lost)).toBe(SIZED)
    expect(standingDefault(lost, SIZED)).toBe(SIZED)
    const other = planRiskDefault(TODAY, null, 'SPX500', 1_000_000)
    expect(standingDefault(SIZED, other)).toBe(other)
  })
})
