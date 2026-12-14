import { describe, expect, it } from 'vitest'

import { namedAfterClose, playAt, type PlayBook, type PlayCard, type PlayChange, type PlayExit } from './named-at.ts'

const PLAY = 'play-a'
const OTHER = 'play-b'
const MAIN = 'none'

/** A trade closed at 12:26:35Z unless a case says otherwise; its history is what the case is about. */
const CLOSE = '2026-11-26T12:26:35Z'
const BEFORE = '2026-11-26T11:14:00Z'
const AFTER = '2026-11-26T12:31:25Z'

const trade = (over: Partial<PlayCard> = {}): PlayCard => ({ id: 'trade', setup_id: PLAY, from_plan_card_id: null, mt5_ticket: 'DEAL:1', pyramid_id: null, ...over })
const exit = (over: Partial<PlayExit> = {}): PlayExit => ({ settles_card_id: 'trade', occurred_at: CLOSE, ...over })
const named = (at: string, to: string | null = PLAY): PlayChange => ({ at, to })
const marked = (cards: readonly PlayCard[], exits: readonly PlayExit[], histories: Readonly<Record<string, readonly PlayChange[]>>): string[] =>
  [...namedAfterClose({ cards, exits, histories: new Map(Object.entries(histories)) } satisfies PlayBook)].sort()

/**
 * **Red-proofs, against this file alone, after a green no-op** (D-1187): the plan ignored; `at` compared as text; `<` for
 * `≤`; the last exit for the first; a later leg judged alone — each red here.
 */
describe('playAt — the play a card named at an instant', () => {
  const history = [named('2026-11-26T10:00:00Z', MAIN), named('2026-11-26T11:00:00Z', PLAY), named('2026-11-26T13:00:00Z', null)]
  const at = (instant: string): string | null => playAt(history, Date.parse(instant))

  it('is the last change written by then; null before the card was written, and once the play was taken off', () => {
    expect(at('2026-11-26T09:59:59Z')).toBeNull()
    expect(at('2026-11-26T10:30:00Z')).toBe(MAIN)
    expect(at('2026-11-26T12:00:00Z')).toBe(PLAY)
    expect(at('2026-11-26T14:00:00Z')).toBeNull()
  })

  it('counts a change of the same second as before it, and reads instants, not text', () => {
    expect(at('2026-11-26T11:00:00Z')).toBe(PLAY)
    // 14:20 at +03:30 is 10:50Z — before the change of 11:00Z, though its text is the greater.
    expect(at('2026-11-26T14:20:00+03:30')).toBe(MAIN)
  })
})

describe('namedAfterClose — one trade', () => {
  it('marks a play put on after the close, and a play changed after it', () => {
    expect(marked([trade()], [exit()], { trade: [named(AFTER)] })).toEqual(['trade'])
    expect(marked([trade()], [exit()], { trade: [named(BEFORE, OTHER), named(AFTER)] })).toEqual(['trade'])
  })

  it('never marks a play named before the close — the same second counts as before', () => {
    expect(marked([trade()], [exit()], { trade: [named(BEFORE)] })).toEqual([])
    expect(marked([trade()], [exit()], { trade: [named(CLOSE)] })).toEqual([])
  })

  it('compares the close’s own offset as an instant', () => {
    // 15:56:35 at +03:30 IS 12:26:35Z: named at 12:31Z is after it, though "12:31" reads as the smaller text.
    const local = exit({ occurred_at: '2026-11-26T15:56:35+03:30' })
    expect(marked([trade()], [local], { trade: [named(AFTER)] })).toEqual(['trade'])
    expect(marked([trade()], [local], { trade: [named(BEFORE)] })).toEqual([])
  })

  it('marks a trade typed after its own close: nothing of it was written by then', () => {
    expect(marked([trade()], [exit()], { trade: [named('2026-11-26T12:30:00Z')] })).toEqual(['trade'])
  })

  it('never marks an open trade, nor a trade that names no play', () => {
    expect(marked([trade()], [], { trade: [named(AFTER)] })).toEqual([])
    expect(marked([trade({ setup_id: null })], [exit()], { trade: [named(BEFORE), named(AFTER, null)] })).toEqual([])
  })

  it('reads the first exit, not the last: a play set between a part close and the last knew part of the outcome', () => {
    const exits = [exit({ occurred_at: '2026-11-26T13:00:00Z' }), exit()]
    expect(marked([trade()], exits, { trade: [named(AFTER)] })).toEqual(['trade'])
  })

  it('takes the mark off when an undo puts the old play back', () => {
    const undone = [named(BEFORE, OTHER), named(AFTER, PLAY), named('2026-11-26T12:40:00Z', OTHER)]
    expect(marked([trade({ setup_id: OTHER })], [exit()], { trade: undone })).toEqual([])
  })

  it('treats «Main» as a play like any other, moved into or out of', () => {
    expect(marked([trade({ setup_id: MAIN })], [exit()], { trade: [named(BEFORE), named(AFTER, MAIN)] })).toEqual(['trade'])
    expect(marked([trade()], [exit()], { trade: [named(BEFORE, MAIN), named(AFTER)] })).toEqual(['trade'])
  })
})

describe('namedAfterClose — its plan', () => {
  const linked = trade({ setup_id: MAIN, from_plan_card_id: 'plan' })

  it('never marks a trade whose plan held that play at the close, however late the trade was linked to it', () => {
    expect(marked([linked], [exit()], { trade: [named(AFTER, MAIN)], plan: [named(BEFORE, MAIN)] })).toEqual([])
  })

  it('marks it when the plan was given the play after the close, and when the plan held another', () => {
    expect(marked([linked], [exit()], { trade: [named(AFTER, MAIN)], plan: [named(AFTER, MAIN)] })).toEqual(['trade'])
    expect(marked([linked], [exit()], { trade: [named(AFTER, MAIN)], plan: [named(BEFORE, PLAY)] })).toEqual(['trade'])
  })

  it('reads a plan that is in the bin now by its history all the same: no card of it is in the book', () => {
    expect(marked([linked], [exit()], { trade: [named(AFTER, MAIN)], plan: [named(BEFORE, MAIN)] })).toEqual([])
  })
})

describe('namedAfterClose — a position is one trade (D-412)', () => {
  const leg1 = trade({ id: 'leg1', mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1' })
  const leg2 = trade({ id: 'leg2', mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', setup_id: null })
  const exit1 = exit({ settles_card_id: 'leg1' })
  const exit2 = exit({ settles_card_id: 'leg2', occurred_at: '2026-11-26T14:00:00Z' })

  it('gives a later leg with no play of its own leg 1’s verdict, on leg 1’s exit — both, or neither', () => {
    // Named between leg 1's exit and leg 2's: alone, leg 2 would read "before".
    expect(marked([leg1, leg2], [exit1, exit2], { leg1: [named(AFTER)] })).toEqual(['leg1', 'leg2'])
    expect(marked([leg1, leg2], [exit1, exit2], { leg1: [named(BEFORE)] })).toEqual([])
  })

  it('marks no leg while leg 1 is open, and no leg still open', () => {
    expect(marked([leg1, leg2], [exit2], { leg1: [named('2026-11-26T15:00:00Z')] })).toEqual([])
    expect(marked([leg1, leg2], [exit1], { leg1: [named(AFTER)] })).toEqual(['leg1'])
  })

  it('judges a leg with a play of its own alone, on its own exit', () => {
    const own = { ...leg2, setup_id: PLAY }
    expect(marked([leg1, own], [exit1, exit2], { leg1: [named(AFTER)], leg2: [named('2026-11-26T13:00:00Z')] })).toEqual(['leg1'])
  })

  it('reads what such a leg took from leg 1 before it had its own: written down later, the same play is not a new one', () => {
    const own = { ...leg2, setup_id: PLAY }
    const late = '2026-11-26T15:00:00Z'
    expect(marked([leg1, own], [exit1, exit2], { leg1: [named(BEFORE)], leg2: [named(late)] })).toEqual([])
    expect(marked([leg1, { ...own, setup_id: OTHER }], [exit1, exit2], { leg1: [named(BEFORE)], leg2: [named(late, OTHER)] })).toEqual(['leg2'])
  })

  it('marks no later leg whose leg 1 is not in the book: with no play of its own it names none', () => {
    expect(marked([leg2], [exit2], { leg1: [named(AFTER)] })).toEqual([])
  })
})
