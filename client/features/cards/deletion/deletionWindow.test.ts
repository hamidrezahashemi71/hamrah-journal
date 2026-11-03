import { describe, expect, it } from 'vitest'

import type { Card } from '../../../../shared/schemas/card.ts'
import {
  DELETE_WINDOW_MS,
  destroyedOnTheirOwn,
  dismissIn,
  dueBatches,
  secondsLeft,
  startWindow,
  startWindowWith,
  visibleBatch,
  withoutBatch,
} from './deletionWindow.ts'

/**
 * **When a card is destroyed, and when it is not** (day 17 §2).
 *
 * These rules were inside the hook that owned the timer, where the only way to reach them was an e2e run — and
 * `data-integrity-reviewer` found two defects there that no spec had covered: a second delete on another day
 * **replaced** the window already running (so that card was never destroyed and could no longer be undone), and a
 * failed restore stranded the rest of the batch. The pure half lives here now, and each case below is one of them.
 */

const card = (id: string): Card => ({ id }) as Card
const AT = 1_000_000

describe('startWindow', () => {
  it('opens a window that runs for fifteen seconds', () => {
    const [batch] = startWindow([], card('a'), 'today', AT)
    expect(batch).toMatchObject({ cards: [card('a')], place: 'today', endsAt: AT + DELETE_WINDOW_MS, dismissed: false })
    expect(DELETE_WINDOW_MS).toBe(15_000)
  })

  it('collapses several deletes in one place into one window, newest last', () => {
    const one = startWindow([], card('a'), 'today', AT)
    const two = startWindow(one, card('b'), 'today', AT + 3_000)
    expect(two).toHaveLength(1)
    expect(two[0]?.cards).toEqual([card('a'), card('b')])
  })

  it('restarts the clock when a card joins, so the last deleted gets its own fifteen seconds', () => {
    const one = startWindow([], card('a'), 'today', AT)
    const two = startWindow(one, card('b'), 'today', AT + 3_000)
    expect(two[0]?.endsAt).toBe(AT + 3_000 + DELETE_WINDOW_MS)
  })

  it('reopens a dismissed window rather than leaving the new card without a strip', () => {
    const dismissed = dismissIn(startWindow([], card('a'), 'today', AT), 'today')
    expect(startWindow(dismissed, card('b'), 'today', AT + 1_000)[0]?.dismissed).toBe(false)
  })

  /**
   * The defect the reviewer found. Deleting here must not touch a window running there: its cards were deleted,
   * its clock was already going, and dropping it would both save them from destruction and take away the Undo.
   */
  it('leaves a window open somewhere else exactly as it was', () => {
    const yesterday = startWindow([], card('a'), 'yesterday', AT)
    const both = startWindow(yesterday, card('b'), 'today', AT + 2_000)
    expect(both).toHaveLength(2)
    expect(both.find((batch) => batch.place === 'yesterday')).toEqual(yesterday[0])
  })
})

describe('startWindowWith — "delete all" for a day (UX-1 item 2, D-363)', () => {
  it('puts every card of the day into this place’s one window, joining one already running', () => {
    const running = startWindow([], card('earlier'), 'today', AT)
    const batches = startWindowWith(running, [card('a'), card('b'), card('c')], 'today', AT + 4_000)
    expect(batches).toHaveLength(1)
    expect(batches[0]).toMatchObject({ cards: [card('earlier'), card('a'), card('b'), card('c')], endsAt: AT + 4_000 + DELETE_WINDOW_MS })
  })

  it('leaves another day’s window, and so its cards’ fate, exactly as it was', () => {
    const yesterday = startWindow([], card('y'), 'yesterday', AT)
    const batches = startWindowWith(yesterday, [card('a'), card('b')], 'today', AT + 9_000)
    expect(batches.find((batch) => batch.place === 'yesterday')).toEqual(yesterday[0])

    /** At yesterday's zero only yesterday's card is due; today's two are still undoable. */
    const { due, waiting } = dueBatches(batches, AT + DELETE_WINDOW_MS)
    expect(due.flatMap((batch) => batch.cards)).toEqual([card('y')])
    expect(waiting.flatMap((batch) => batch.cards)).toEqual([card('a'), card('b')])
  })

  it('opens nothing for an empty day', () => {
    expect(startWindowWith([], [], 'today', AT)).toEqual([])
  })
})

describe('dueBatches', () => {
  it('fires a window the moment its clock reaches zero, and not before', () => {
    const batches = startWindow([], card('a'), 'today', AT)
    expect(dueBatches(batches, AT + DELETE_WINDOW_MS - 1).due).toEqual([])
    expect(dueBatches(batches, AT + DELETE_WINDOW_MS).due).toEqual(batches)
  })

  it('fires every window that has run out, wherever it was opened', () => {
    const early = startWindow([], card('a'), 'yesterday', AT)
    const both = startWindow(early, card('b'), 'today', AT + 5_000)
    const { due, waiting } = dueBatches(both, AT + DELETE_WINDOW_MS + 1)
    expect(due.map((batch) => batch.place)).toEqual(['yesterday'])
    expect(waiting.map((batch) => batch.place)).toEqual(['today'])
  })
})

describe('what the strip shows', () => {
  const batches = startWindow(startWindow([], card('a'), 'yesterday', AT), card('b'), 'today', AT)

  it('shows the window of the place he is looking at', () => {
    expect(visibleBatch(batches, 'today', false)?.cards).toEqual([card('b')])
    expect(visibleBatch(batches, 'elsewhere', false)).toBeNull()
  })

  it('hides it while a dialog is open, without touching the clock', () => {
    expect(visibleBatch(batches, 'today', true)).toBeNull()
    expect(dueBatches(batches, AT + DELETE_WINDOW_MS).due).toHaveLength(2)
  })

  it('hides it once dismissed — and the window is still due at zero', () => {
    const dismissed = dismissIn(batches, 'today')
    expect(visibleBatch(dismissed, 'today', false)).toBeNull()
    expect(dueBatches(dismissed, AT + DELETE_WINDOW_MS).due).toHaveLength(2)
    expect(dismissed.find((batch) => batch.place === 'yesterday')?.dismissed, 'only this place').toBe(false)
  })

  it('counts whole seconds down to zero and no further', () => {
    const [batch] = batches
    if (batch === undefined) throw new Error('a window')
    expect(secondsLeft(batch, AT)).toBe(15)
    expect(secondsLeft(batch, AT + 8_200)).toBe(7)
    expect(secondsLeft(batch, AT + DELETE_WINDOW_MS + 5_000)).toBe(0)
  })
})

describe('withoutBatch', () => {
  it('takes one window out and leaves the others', () => {
    const batches = startWindow(startWindow([], card('a'), 'yesterday', AT), card('b'), 'today', AT)
    const [first] = batches
    if (first === undefined) throw new Error('a window')
    expect(withoutBatch(batches, first).map((batch) => batch.place)).toEqual(['today'])
  })
})

describe('destroyedOnTheirOwn — LIVE-1 (`data-integrity-reviewer`, m3)', () => {
  it('leaves out a #live whose trade is destroyed in the same go — the CASCADE takes it — and keeps every other card', () => {
    const trade = { id: 't', live_of_card_id: null }
    const itsLive = { id: 'l', live_of_card_id: 't' }
    const otherLive = { id: 'm', live_of_card_id: 'elsewhere' }
    const note = { id: 'n', live_of_card_id: null }
    expect(destroyedOnTheirOwn([trade, itsLive, otherLive, note]).map((one) => one.id)).toEqual(['t', 'm', 'n'])
    expect(destroyedOnTheirOwn([itsLive]).map((one) => one.id)).toEqual(['l']) // its trade not in this go: asked for itself
  })
})
