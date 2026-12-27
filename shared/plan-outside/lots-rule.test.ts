import { describe, expect, it } from 'vitest'

import { lotsRule } from './lots-rule.ts'

/** R3 (SCAN-2, D-1265). Red-proof 9 of the plan: a half raised above its block figure fails the loop. */
const GOLD = { lot_step: 1, min_lot: 1 }
const INDEX = { lot_step: 10, min_lot: 10 }

describe('one target', () => {
  it('takes the smaller of the block’s lots and the journal’s, and says whose', () => {
    expect(lotsRule({ total: 10, first: null }, 25, GOLD, false)).toEqual({ total: 10, first: null, by: 'BLOCK', tooSmall: false })
    expect(lotsRule({ total: 25, first: null }, 25, GOLD, false)).toMatchObject({ total: 25, by: 'BLOCK' })
    expect(lotsRule({ total: 40, first: null }, 25, GOLD, false)).toMatchObject({ total: 25, by: 'JOURNAL' })
  })

  it('takes the journal’s when the block names none', () => {
    expect(lotsRule(null, 25, GOLD, false)).toMatchObject({ total: 25, by: 'JOURNAL' })
  })

  it('sizes nothing when the journal’s own size is not known, or is none', () => {
    const nothing = { total: null, first: null, by: null, tooSmall: false }
    expect(lotsRule({ total: 10, first: null }, null, GOLD, false)).toEqual(nothing)
    expect(lotsRule({ total: 10, first: 5 }, null, GOLD, true)).toEqual(nothing)
    expect(lotsRule({ total: 10, first: null }, 0, GOLD, false)).toEqual(nothing)
  })
})

describe('two targets', () => {
  it('keeps the halves as written when they fit', () => {
    expect(lotsRule({ total: 20, first: 15 }, 20, GOLD, true)).toEqual({ total: 20, first: 15, by: 'BLOCK', tooSmall: false })
  })

  it('lowers both in the block’s proportion, the odd lot to the nearer target', () => {
    expect(lotsRule({ total: 20, first: 10 }, 13, GOLD, true)).toEqual({ total: 13, first: 7, by: 'JOURNAL', tooSmall: false })
    expect(lotsRule({ total: 30, first: 20 }, 10, GOLD, true)).toMatchObject({ total: 10, first: 7 })
  })

  it('parts the journal’s size evenly when the block names no lots', () => {
    expect(lotsRule(null, 13, GOLD, true)).toMatchObject({ total: 13, first: 7, by: 'JOURNAL' })
  })

  it('is one target when a half would be below the symbol’s smallest', () => {
    expect(lotsRule({ total: 20, first: 10 }, 1, GOLD, true)).toEqual({ total: 1, first: null, by: 'JOURNAL', tooSmall: true })
    expect(lotsRule({ total: 100, first: 90 }, 40, INDEX, true)).toEqual({ total: 40, first: null, by: 'JOURNAL', tooSmall: true })
    expect(lotsRule({ total: 6, first: 3 }, 50, { lot_step: 1, min_lot: 5 }, true)).toEqual({ total: 6, first: null, by: 'BLOCK', tooSmall: true })
  })

  it('never raises a half above the block’s figure, nor the sum above the journal’s, for any lots', () => {
    let seed = 20_261_227
    const next = (upTo: number): number => { seed = (seed * 48_271) % 2_147_483_647; return 1 + (seed % upTo) }
    for (let round = 0; round < 20_000; round += 1) {
      const step = [1, 10, 100][next(3) - 1] ?? 1
      const [first, second, journal] = [next(500) * step, next(500) * step, next(900) * step]
      const answer = lotsRule({ total: first + second, first }, journal, { lot_step: step, min_lot: step }, true)
      const said = JSON.stringify({ step, first, second, journal, answer })
      expect(answer.total, said).toBe(Math.min(journal, first + second))
      if (answer.first === null || answer.total === null) { expect(answer.tooSmall, said).toBe(true); continue }
      expect(answer.first <= first && answer.total - answer.first <= second, said).toBe(true)
      expect(answer.first % step === 0 && (answer.total - answer.first) % step === 0 && answer.first >= step && answer.total - answer.first >= step, said).toBe(true)
    }
  })

  it('is exact past a double’s integers', () => {
    const huge = 900_719_925_474_099
    expect(lotsRule({ total: huge * 9, first: huge * 6 }, huge * 3, GOLD, true)).toMatchObject({ total: huge * 3, first: huge * 2 })
  })
})
