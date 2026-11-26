import { describe, expect, it } from 'vitest'

import { DEALS, POSITION_385781746 } from '../../server/test-support/deals-snapshot.ts'
import { DealSchema, DealsSnapshotSchema, sideOfDeal } from './deal.ts'

/**
 * **The deal's `reason`, and the two connectors that may be answering** (EXIT-PRICE part 1, D-459). `DealSchema` is
 * strict, so a key it does not know makes a whole reading unreadable: the one before `reason` must still parse, and
 * the one after it must too.
 *
 * Red-proof, against this file alone: `reason` made required — the first case went red; `reason` removed from the
 * schema — the second did.
 */
describe('a deal, from a connector before `reason` and from one after', () => {
  const [closing] = DEALS.deals.filter((deal) => sideOfDeal(deal.entry) === 'closing')
  if (closing === undefined) throw new Error('the fixture has no closing deal')

  it('reads his 10-06 history as an older connector answered it, with no reason on any deal', () => {
    expect(DEALS.deals.every((deal) => !('reason' in deal))).toBe(true)
    expect(DealsSnapshotSchema.safeParse(DEALS).success).toBe(true)
    expect(DealSchema.parse(closing).reason).toBeUndefined()
  })

  it('reads the same deal with its reason, as a number and nothing else', () => {
    expect(DealSchema.parse({ ...closing, reason: 4 }).reason).toBe(4)
    expect(DealSchema.parse({ ...closing, reason: 0 }).reason).toBe(0)
    for (const reason of ['SL', -1, null, 4.5]) expect(DealSchema.safeParse({ ...closing, reason }).success, String(reason)).toBe(false)
  })

  it('still refuses a key it does not know', () => {
    expect(DealSchema.safeParse({ ...closing, sl: 416_073 }).success).toBe(false)
  })
})

/**
 * **Whether the terminal was connected, from a connector before it and from one after** (EXEC-SENT-1, D-1101) —
 * reported on the snapshot, never a refusal; absent from an older connector, and then absent after the parse too.
 * Red-proof, this file alone: `connected` made required — the first case went red.
 */
describe('a deals snapshot’s `connected`', () => {
  it('is absent from an older connector, and stays absent', () => {
    expect('connected' in DEALS).toBe(false)
    expect('connected' in DealsSnapshotSchema.parse(DEALS)).toBe(false)
  })

  it('is a boolean when the connector says it, and nothing else', () => {
    expect(DealsSnapshotSchema.parse({ ...DEALS, connected: true }).connected).toBe(true)
    expect(DealsSnapshotSchema.parse({ ...DEALS, connected: false }).connected).toBe(false)
    for (const connected of [1, 'yes', null]) expect(DealsSnapshotSchema.safeParse({ ...DEALS, connected }).success, String(connected)).toBe(false)
  })
})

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
