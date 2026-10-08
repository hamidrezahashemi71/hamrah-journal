import { describe, expect, it } from 'vitest'

import { POSITION_385781746 } from '../../server/test-support/deals-snapshot.ts'
import { sideOfDeal } from './deal.ts'

/**
 * **The classifier: which side of a position a deal stands for** (day 23B-1c). Its own entry, nothing else.
 */
describe('sideOfDeal', () => {
  it.each([
    ['IN', 'opening'],
    ['OUT', 'closing'],
    // A close-by writes one OUT_BY deal per position, each with its own profit: each is a real close.
    ['OUT_BY', 'closing'],
  ] as const)('reads %s as %s', (entry, side) => {
    expect(sideOfDeal(entry)).toBe(side)
  })

  /** A reversal closes one position and opens another in one deal — neither side, refused by name. */
  it('reads INOUT as neither', () => {
    expect(sideOfDeal('INOUT')).toBeNull()
  })

  /**
   * **His 342040905, the case `FARSI_COPY_REVIEW.md` §31 got wrong.** It closed position 385781746 eleven
   * seconds after `342040841` opened it, by hand, and the copy cited it as "not a closing deal". A deal that
   * closes quickly, at a loss, by hand, is still a close.
   */
  it('reads his 342040905 as closing, and the deal it closed as opening', () => {
    const [opened, closed] = POSITION_385781746
    expect(closed.position_id).toBe(opened.position_id)
    expect(sideOfDeal(opened.entry)).toBe('opening')
    expect(sideOfDeal(closed.entry)).toBe('closing')
  })
})
