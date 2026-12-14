import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { setMovedTo } from './card-feed-place.ts'
import { PlaceOnCreate } from './card-refusals.ts'
import { BY_OWNER } from './card-revisions.ts'
import { setTackPlace } from './card-tack.ts'
import { createCard, getCard, updateCard, type CardUpdate } from './cards.ts'
import { deleteCard, restoreCard } from './deleted-cards.ts'

/**
 * **What lets a moved card's place go** (FEED-MOVE-1, D-1179): his own edit of its time or its day — inside `updateCard`, for
 * every caller — and nothing else. The place's clear and the tack's are two (D-1117): a time edit lets the place go and leaves
 * the tack; a day move lets both go.
 *
 * Red-proofs, each against this file alone: the clear dropped; done on every patch; asked of the spelling; the returned card not
 * cleared; merged with the tack's (a time edit then clears the tack, or leaves the place); the pair taken out of `NEVER_UPDATED`.
 */
const DAY = '2026-11-30'
const WRITTEN = '2026-11-30T13:20:00+03:30'
const PLACE = { moved_to_at: '2026-11-30T09:46:00.000Z', moved_to_index: 2.5 } as const
const NONE = { moved_to_at: null, moved_to_index: null } as const
const LATER = '2026-11-30T15:00:00+03:30'

let temp: TempDb
let accountId: string
let card: Card
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount()).id
  const made = createCard(temp.db, makeCard(accountId, { kind: 'NOTE', timeframe: null, day: DAY, occurred_at: WRITTEN, sort_index: 4 }), BY_OWNER)
  setMovedTo(temp.db, made.id, { at: PLACE.moved_to_at, index: PLACE.moved_to_index })
  setTackPlace(temp.db, made.id, 1)
  card = getCard(temp.db, made.id) as Card
  expect(card).toMatchObject({ ...PLACE, day_tack: 1 })
})
afterEach(() => { temp.cleanup() })

/** The edit, its answer held to the row it left. */
function edit(patch: CardUpdate): Card {
  const answer = updateCard(temp.db, card.id, patch, LATER, BY_OWNER) as Card
  expect(getCard(temp.db, card.id), 'the answer is the row').toEqual(answer)
  return answer
}

describe('a moved card he edits', () => {
  it('goes to the time he gives it: the place goes, the tack stays', () => {
    expect(edit({ occurred_at: '2026-11-30T11:05:00+03:30' })).toMatchObject({ ...NONE, day_tack: 1, occurred_at: '2026-11-30T11:05:00+03:30', sort_index: 4 })
  })

  it('goes to the day he gives it, its time of day kept or not: the place and the tack go', () => {
    expect(edit({ day: '2026-12-01', sort_index: 0 })).toMatchObject({ ...NONE, day_tack: null, occurred_at: WRITTEN })
    expect(setMovedTo(temp.db, card.id, { at: PLACE.moved_to_at, index: PLACE.moved_to_index })).toBe(true)
    expect(edit({ day: '2026-12-02', occurred_at: '2026-12-02T10:00:00+03:30' })).toMatchObject({ ...NONE, day_tack: null, occurred_at: '2026-12-02T10:00:00+03:30' })
  })

  it('stays where he put it through every other edit — its words, and the same time sent again in any spelling', () => {
    expect(edit({ body: 'Other words.' })).toMatchObject({ ...PLACE, day_tack: 1, body: 'Other words.' })
    expect(edit({ occurred_at: WRITTEN, day: DAY })).toMatchObject({ ...PLACE, day_tack: 1 })
    expect(edit({ occurred_at: '2026-11-30T09:50:00Z' })).toMatchObject({ ...PLACE, day_tack: 1, occurred_at: '2026-11-30T09:50:00Z' })
  })

  it('is never moved by a patch: a pair sent by hand is dropped, as ★ is', () => {
    expect(edit({ body: 'Other words.', moved_to_at: '2026-11-30T01:00:00Z', moved_to_index: 9.5 } as CardUpdate)).toMatchObject(PLACE)
  })
})

describe('setMovedTo', () => {
  const was = (): Card => getCard(temp.db, card.id) as Card

  it('writes the two columns of one card and nothing else of it — its own time, its stamps, its history', () => {
    const other = createCard(temp.db, makeCard(accountId, { kind: 'NOTE', timeframe: null, day: DAY, occurred_at: WRITTEN, sort_index: 5 }), BY_OWNER)
    const revisions = temp.db.prepare('SELECT * FROM card_revisions ORDER BY id').all()
    expect(setMovedTo(temp.db, card.id, { at: PLACE.moved_to_at, index: -0.5 })).toBe(true)
    expect(was()).toEqual({ ...card, moved_to_index: -0.5 })
    expect(setMovedTo(temp.db, card.id, null)).toBe(true)
    expect(was()).toEqual({ ...card, ...NONE })
    expect(getCard(temp.db, other.id)).toEqual(other)
    expect(temp.db.prepare('SELECT * FROM card_revisions ORDER BY id').all()).toEqual(revisions)
  })

  it('never reaches a card in the bin, which keeps its place and comes back to it', () => {
    deleteCard(temp.db, card.id, LATER)
    expect(setMovedTo(temp.db, card.id, null)).toBe(false)
    restoreCard(temp.db, card.id)
    expect(was()).toMatchObject(PLACE)
  })
})

describe('a new card', () => {
  it('is never made moved — a copy of a moved card would carry its place', () => {
    expect(() => createCard(temp.db, makeCard(accountId, { kind: 'NOTE', timeframe: null, day: DAY, ...PLACE }), BY_OWNER)).toThrow(PlaceOnCreate)
  })
})
