import { describe, expect, it } from 'vitest'

import { deal, NOON } from './live-guard/test-facts.ts'
import { pyramidsOf } from './pyramids.ts'

/**
 * **Which positions are legs of one pyramid** (5L-B2; Addendum B §7 and the detection cases of its §9). Every case is
 * a handful of deals on the broker's clock, minutes after noon.
 *
 * Red-proofs, each run against this file alone (eight): the direction left out of the group; a leg joined to a pyramid
 * whose legs had all closed; a partial close taken as the leg's end; a leg's number taken from the legs still open
 * instead of all of them; a position opened in the closing second joined; a position with no opening in the read
 * ignored; a reversal ignored; the direction of a position with no opening read as its closing deal's own — each
 * turned a case below red.
 */
const at = (minutes: number): number => NOON + minutes * 60
const open = (id: number, minutes: number, more: Partial<Parameters<typeof deal>[0]> = {}) =>
  deal({ entry: 'IN', position_id: id, ticket: `DEAL:${String(id * 10)}`, broker_time_unix: at(minutes), ...more })
const close = (id: number, minutes: number, more: Partial<Parameters<typeof deal>[0]> = {}) =>
  deal({ entry: 'OUT', position_id: id, deal_type: 'SELL', broker_time_unix: at(minutes), ...more })
const leg = (pyramid: number, leg_index: number) => ({ state: 'leg', pyramid_id: `DEAL:${String(pyramid * 10)}`, leg_index })

describe('a pyramid, from the deals alone', () => {
  it('is one position on its own: leg 1 of a pyramid named after its own opening deal', () => {
    expect(pyramidsOf([open(1, 0)]).get(1)).toEqual(leg(1, 1))
  })

  it('numbers the legs opened while an earlier one was open, by opening time', () => {
    const legs = pyramidsOf([open(1, 0), open(2, 10), open(3, 20)])
    expect([legs.get(1), legs.get(2), legs.get(3)]).toEqual([leg(1, 1), leg(1, 2), leg(1, 3)])
  })

  it('does not depend on the order the deals arrive in', () => {
    const legs = pyramidsOf([open(3, 20), open(1, 0), open(2, 10)])
    expect([legs.get(1), legs.get(2), legs.get(3)]).toEqual([leg(1, 1), leg(1, 2), leg(1, 3)])
  })

  it('keeps the other direction and another symbol apart', () => {
    const legs = pyramidsOf([open(1, 0), open(2, 10, { deal_type: 'SELL' }), open(3, 20, { symbol: 'US30' }), open(4, 30)])
    expect([legs.get(1), legs.get(2), legs.get(3), legs.get(4)]).toEqual([leg(1, 1), leg(2, 1), leg(3, 1), leg(1, 2)])
  })

  it('begins a new pyramid once every leg has closed', () => {
    const legs = pyramidsOf([open(1, 0), close(1, 5), open(2, 10)])
    expect(legs.get(2)).toEqual(leg(2, 1))
  })

  /** Leg 1 is stopped out at minute 15 while leg 2 stays open: leg 3 is still the pyramid's third. */
  it('keeps the pyramid, and every leg’s number, when a leg is stopped out while another stays open', () => {
    const legs = pyramidsOf([open(1, 0), open(2, 10), close(1, 15), open(3, 20)])
    expect([legs.get(1), legs.get(2), legs.get(3)]).toEqual([leg(1, 1), leg(1, 2), leg(1, 3)])
  })

  /** 0.15 lot opened, 0.10 closed at minute 5: 0.05 is still open at minute 10, so position 2 is an add. */
  it('leaves a leg open after a partial close, and ends it with the close that takes the rest', () => {
    const partly = [open(1, 0, { volume_lots_hundredths: 15 }), close(1, 5, { volume_lots_hundredths: 10 })]
    expect(pyramidsOf([...partly, open(2, 10)]).get(2)).toEqual(leg(1, 2))
    expect(pyramidsOf([...partly, close(1, 8, { volume_lots_hundredths: 5 }), open(2, 10)]).get(2)).toEqual(leg(2, 1))
  })

  it('does not join a position opened in the very second the last leg closed', () => {
    expect(pyramidsOf([open(1, 0), close(1, 10), open(2, 10)]).get(2)).toEqual(leg(2, 1))
  })

  it('judges a short pyramid by the same rule', () => {
    const legs = pyramidsOf([open(1, 0, { deal_type: 'SELL' }), open(2, 10, { deal_type: 'SELL' })])
    expect(legs.get(2)).toEqual(leg(1, 2))
  })
})

describe('unknown, never guessed', () => {
  /** Position 1 closes at minute 15 and its opening is older than the read: it was open when position 2 opened. */
  it('is unknown for a position whose opening is not in the read, and for the add that joined it', () => {
    const legs = pyramidsOf([close(1, 15), open(2, 10), open(3, 20)])
    expect([legs.get(1), legs.get(2), legs.get(3)]).toEqual([{ state: 'unknown' }, { state: 'unknown' }, { state: 'unknown' }])
  })

  it('is known again for a position opened after that one closed and its adds were gone', () => {
    const legs = pyramidsOf([close(1, 15), open(2, 20)])
    expect(legs.get(2)).toEqual(leg(2, 1))
  })

  it('reads the direction of a position with no opening from its close, so the other side is untouched', () => {
    // A SELL closes a long: the short opened at minute 10 is not its add.
    expect(pyramidsOf([close(1, 15), open(2, 10, { deal_type: 'SELL' })]).get(2)).toEqual(leg(2, 1))
  })

  it('is unknown for a position a reversal touched', () => {
    expect(pyramidsOf([open(1, 0), deal({ entry: 'INOUT', position_id: 1, broker_time_unix: at(5) })]).get(1)).toEqual({ state: 'unknown' })
  })
})
