import { describe, expect, it } from 'vitest'

import {
  dropOf,
  fill,
  isMeasuring,
  markUploaded,
  moveBy,
  planCommit,
  removeAt,
  renumbered,
  reserve,
  stageExisting,
  type PendingImage,
  type StagedImage,
} from './staged.ts'
import type { CardImage } from '../../../../shared/schemas/card-image.ts'

/** Measured files on the end — what a paste amounts to once every slot is filled. */
function append(staged: readonly StagedImage[], added: readonly PendingImage[]): StagedImage[] {
  return added.reduce(
    (list, entry) => fill(list, entry),
    reserve(staged, added.map((entry) => entry.key)),
  )
}

/**
 * The staging model, tested as plain values. No DOM, no fetch, no card — which is the point of
 * keeping it pure: the ordering rules are the part that goes subtly wrong, and they are cheap to
 * pin down here and expensive to pin down through a browser.
 */

function image(id: string, sortIndex: number): CardImage {
  return {
    id,
    card_id: '00000000-0000-4000-8000-00000000000c',
    file_path: `2026/09/${id}.png`,
    thumb_path: null,
    original_name: null,
    mime_type: 'image/png',
    byte_size: 100,
    width: 1920,
    height: 1080,
    sort_index: sortIndex,
    created_at: '2026-09-09T23:30:00+03:30',
  }
}

function pending(key: string): PendingImage {
  return {
    key,
    state: 'pending',
    file: new File([new Uint8Array([1])], `${key}.png`, { type: 'image/png' }),
    previewUrl: `blob:${key}`,
    width: 800,
    height: 600,
    thumbnail: null,
  }
}

const A = image('00000000-0000-4000-8000-0000000000a1', 0)
const B = image('00000000-0000-4000-8000-0000000000b2', 1)
const C = image('00000000-0000-4000-8000-0000000000c3', 2)

const keys = (staged: readonly StagedImage[]): string[] => staged.map((entry) => entry.key)

describe('stageExisting', () => {
  it('keeps the server order and keys each entry by its own id', () => {
    expect(keys(stageExisting([A, B, C]))).toEqual([A.id, B.id, C.id])
  })

  it('is empty for a card being created', () => {
    expect(stageExisting([])).toEqual([])
  })
})

describe('append', () => {
  it('puts new files after the existing ones, in the order they arrived', () => {
    const staged = append(stageExisting([A]), [pending('p1'), pending('p2')])

    expect(keys(staged)).toEqual([A.id, 'p1', 'p2'])
  })
})

describe('removeAt', () => {
  it('takes out exactly the one asked for', () => {
    expect(keys(removeAt(stageExisting([A, B, C]), 1))).toEqual([A.id, C.id])
  })

  it('leaves the list alone for an index that is not there', () => {
    expect(keys(removeAt(stageExisting([A, B]), 5))).toEqual([A.id, B.id])
  })
})

describe('moveBy', () => {
  it('moves one to the right', () => {
    expect(keys(moveBy(stageExisting([A, B, C]), 0, 1))).toEqual([B.id, A.id, C.id])
  })

  it('moves one to the left', () => {
    expect(keys(moveBy(stageExisting([A, B, C]), 2, -1))).toEqual([A.id, C.id, B.id])
  })

  it('moves a pending file among stored ones', () => {
    const staged = append(stageExisting([A, B]), [pending('p1')])

    expect(keys(moveBy(staged, 2, -1))).toEqual([A.id, 'p1', B.id])
  })

  /**
   * The same array, not a copy. The strip disables the button at each end; returning a fresh
   * array anyway would re-render for a move that did not happen, and would hide a caller that
   * had stopped honouring the disabled state.
   */
  it.each([
    ['left off the front', 0, -1],
    ['right off the back', 2, 1],
  ])('is a no-op returning the same array when moving %s', (_why, index, delta) => {
    const staged = stageExisting([A, B, C])

    expect(moveBy(staged, index, delta)).toBe(staged)
  })
})

describe('markUploaded — what makes a retry safe', () => {
  it('turns the pending entry into a kept one, keyed by its new server id', () => {
    const staged = append(stageExisting([A]), [pending('p1')])

    const after = markUploaded(staged, 'p1', B)

    expect(keys(after)).toEqual([A.id, B.id])
    expect(after[1]).toEqual({ key: B.id, state: 'kept', image: B })
  })

  it('leaves its position alone, so a marked upload does not jump in the strip', () => {
    const staged = moveBy(append(stageExisting([A]), [pending('p1')]), 1, -1)
    expect(keys(staged)).toEqual(['p1', A.id])

    expect(keys(markUploaded(staged, 'p1', B))).toEqual([B.id, A.id])
  })

  it('touches nothing for a key that is not staged', () => {
    const staged = stageExisting([A])

    expect(markUploaded(staged, 'gone', B)).toEqual(staged)
  })

  /**
   * The defect this exists for, as a test.
   *
   * Save a new card with two pasted screenshots; the first uploads, the second is refused. The
   * dialog stays open (UX rule 4) and Save is pressed again. Without marking, the second attempt
   * re-uploads the first screenshot, and the copy already on the server becomes an orphan row
   * with a file behind it — SPEC.md §5's "any orphan row or file is a bug".
   */
  it('makes a second commit send only what is still outstanding', () => {
    const p1 = pending('p1')
    const p2 = pending('p2')
    const staged = append([], [p1, p2])

    // First attempt: both are pending, both would be sent.
    expect(planCommit(staged, []).uploads).toEqual([p1, p2])

    // p1 lands, p2 is refused, and the commit throws. p1 is marked before the throw.
    const afterPartial = markUploaded(staged, 'p1', A)

    // The retry sends p2 alone. p1 is now a kept image, not an upload.
    expect(planCommit(afterPartial, []).uploads).toEqual([p2])
    expect(planCommit(afterPartial, []).deletedIds).toEqual([])
  })

  it('does not ask to delete an image it only just uploaded', () => {
    // `original` is what the card had when the dialog opened — a newly uploaded image is not in
    // it, so it must not be read as "was there, now gone".
    const staged = markUploaded(append(stageExisting([A]), [pending('p1')]), 'p1', B)

    expect(planCommit(staged, [A]).deletedIds).toEqual([])
  })
})

describe('planCommit', () => {
  it('asks for nothing when nothing changed', () => {
    expect(planCommit(stageExisting([A, B]), [A, B])).toEqual({
      deletedIds: [],
      uploads: [],
      reordered: false,
    })
  })

  it('deletes exactly the image that was taken out', () => {
    const staged = removeAt(stageExisting([A, B, C]), 1)

    expect(planCommit(staged, [A, B, C])).toEqual({
      deletedIds: [B.id],
      uploads: [],
      // A and C are still in their stored relative order, so the server's own re-index is right.
      reordered: false,
    })
  })

  /**
   * The common case, and the one worth keeping cheap: open a card, paste two screenshots, save.
   * The upload route appends, so the order the server lands on is already the order on screen —
   * and a reorder request that would change nothing should not be sent.
   */
  it('skips the reorder when new files are simply appended', () => {
    const p1 = pending('p1')
    const p2 = pending('p2')
    const staged = append(stageExisting([A]), [p1, p2])

    expect(planCommit(staged, [A])).toEqual({
      deletedIds: [],
      uploads: [p1, p2],
      reordered: false,
    })
  })

  it('asks for a reorder when a new file was moved ahead of an existing one', () => {
    const staged = moveBy(append(stageExisting([A, B]), [pending('p1')]), 2, -2)

    expect(keys(staged)).toEqual(['p1', A.id, B.id])
    expect(planCommit(staged, [A, B]).reordered).toBe(true)
  })

  it('asks for a reorder when two existing images were swapped', () => {
    const staged = moveBy(stageExisting([A, B, C]), 0, 1)

    expect(planCommit(staged, [A, B, C])).toEqual({
      deletedIds: [],
      uploads: [],
      reordered: true,
    })
  })

  it('uploads everything and deletes everything when a card is emptied and refilled', () => {
    const p1 = pending('p1')
    const staged = append([], [p1])

    expect(planCommit(staged, [A, B])).toEqual({
      deletedIds: [A.id, B.id],
      uploads: [p1],
      reordered: false,
    })
  })

  it('has nothing to delete for a card that is being created', () => {
    const p1 = pending('p1')

    expect(planCommit(append([], [p1]), [])).toEqual({
      deletedIds: [],
      uploads: [p1],
      reordered: false,
    })
  })

  /** The save-while-decoding loss, as the plan's own refusal: a strip still measuring is not a strip. */
  it('refuses a list with a file still being measured', () => {
    const staged = reserve(append([], [pending('p1')]), ['p2'])

    expect(() => planCommit(staged, [])).toThrow('still being added')
  })
})

/**
 * **Paste order is decided when the paste arrives, not when its thumbnail is ready** (11e, D-137).
 *
 * The 11d defect, as values: two pastes whose measurements finish in the opposite order. Before the
 * slot existed, the list held whichever finished first.
 */
describe('reserve and fill — the order of arrival', () => {
  it('keeps paste order when the second paste finishes measuring first', () => {
    const reserved = reserve(reserve(stageExisting([A]), ['large']), ['small'])

    const afterSmall = fill(reserved, pending('small'))
    const afterBoth = fill(afterSmall, pending('large'))

    expect(keys(afterBoth)).toEqual([A.id, 'large', 'small'])
    expect(afterBoth.map((entry) => entry.state)).toEqual(['kept', 'pending', 'pending'])
  })

  it('fills a place he moved while it was measuring, where it now is', () => {
    const moved = moveBy(reserve(stageExisting([A]), ['p1']), 1, -1)

    expect(keys(fill(moved, pending('p1')))).toEqual(['p1', A.id])
  })

  it('does not bring back a place removed while it was measuring', () => {
    const removed = removeAt(reserve(stageExisting([A]), ['p1']), 1)

    expect(keys(fill(removed, pending('p1')))).toEqual([A.id])
  })

  it('says whether anything is still measuring', () => {
    const reserved = reserve([], ['p1'])

    expect(isMeasuring(reserved)).toBe(true)
    expect(isMeasuring(fill(reserved, pending('p1')))).toBe(false)
  })
})

/** UX-12 item 6 (D-1114). Red-proofs, each against this file alone: the delta off by one; a drop on itself moved; foreign text read. */
describe('dropOf — a thumbnail dropped on another’s place', () => {
  it('is the arrows’ own move to that place, either way along', () => {
    const list = append([], [pending('p0'), pending('p1'), pending('p2')])
    const drop = (from: number, to: number): string[] => {
      const move = dropOf(String(from), to, list.length)
      return (move === null ? list : moveBy(list, move.index, move.delta)).map((entry) => entry.key)
    }
    expect(dropOf('0', 2, 3)).toEqual({ index: 0, delta: 2 })
    expect(drop(0, 2)).toEqual(['p1', 'p2', 'p0'])
    expect(drop(2, 0)).toEqual(['p2', 'p0', 'p1'])
    expect(drop(1, 2)).toEqual(['p0', 'p2', 'p1'])
  })

  it('is nothing on itself, nor for anything that is not a place of this strip', () => {
    expect(dropOf('1', 1, 3)).toBeNull()
    expect(['', '3', '-1', '1.5', 'x', ' 1', 'https://a/b.png'].map((data) => dropOf(data, 0, 3))).toEqual(Array.from({ length: 7 }, () => null))
  })
})

/**
 * UX-12 item 5 (D-1113). Red-proofs, each against this file alone: pending pictures counted; a removed picture counted as
 * moved; the place compared with the order of what is left.
 */
describe('renumbered — a stored picture wearing another number than it is stored with', () => {
  const saved = [A, B]
  const kept = stageExisting(saved)

  it('is not, as it opens, nor with a paste on the end, nor with nothing stored', () => {
    expect(renumbered(kept, saved)).toBe(false)
    expect(renumbered(append(kept, [pending('p1')]), saved)).toBe(false)
    expect(renumbered(append([], [pending('p1'), pending('p2')]), [])).toBe(false)
    expect(renumbered(moveBy(append([], [pending('p1'), pending('p2')]), 0, 1), [])).toBe(false)
  })

  it('is, once one is moved — and not any more once it is moved back', () => {
    const moved = moveBy(kept, 1, -1)
    expect(renumbered(moved, saved)).toBe(true)
    expect(renumbered(moveBy(moved, 0, 1), saved)).toBe(false)
  })

  it('is, when a paste is moved before them, or the first of them is removed — never for the last', () => {
    expect(renumbered(moveBy(append(kept, [pending('p1')]), 2, -2), saved)).toBe(true)
    expect(renumbered(removeAt(kept, 0), saved)).toBe(true)
    expect(renumbered(removeAt(kept, 1), saved)).toBe(false)
  })
})
