import { describe, expect, it } from 'vitest'

import type { Card } from '../../../shared/schemas/card.ts'
import { moveRefusalIn, putBackOf } from './api.ts'

/**
 * **What the undo sends, and what a refusal says** (FEED-MOVE-1, D-1184) — the two that are pure; the route's own answers are
 * `server/http/feed-move.integration.test.ts`'s. Red-proof, this file alone: the undo's body from the wrong half of the answer.
 */
const answered = (moved_to_at: string | null, moved_to_index: number | null): Card =>
  ({ id: 'one', day: '2026-11-30', occurred_at: '2026-11-30T13:20:00+03:30', moved_to_at, moved_to_index } as Card)

describe('putBackOf', () => {
  it('asks for the place it held before, instead of the one this move gave it — with the day and the time it answered', () => {
    const was = { at: '2026-11-30T09:00:00.000Z', index: 2.5 }
    expect(putBackOf({ card: answered('2026-11-30T09:46:00.000Z', 4.5), was })).toEqual({
      to: 'place', place: was, instead_of: { at: '2026-11-30T09:46:00.000Z', index: 4.5 }, day: '2026-11-30', occurred_at: '2026-11-30T13:20:00+03:30',
    })
  })

  it('a card that had never moved goes back to its own time; one dropped back home had no place left to replace', () => {
    expect(putBackOf({ card: answered('2026-11-30T09:46:00.000Z', 4.5), was: null }).place).toBeNull()
    expect(putBackOf({ card: answered(null, null), was: { at: '2026-11-30T09:00:00.000Z', index: 2.5 } }).instead_of).toBeNull()
  })
})

describe('moveRefusalIn', () => {
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
  it('reads the reason of a 409 and leaves the body to be read; every other answer is the server’s own to say', async () => {
    const refused = answer(409, { error: 'x', refusal: 'DAY_CHANGED' })
    expect(await moveRefusalIn(refused)).toBe('DAY_CHANGED')
    expect(await refused.json()).toEqual({ error: 'x', refusal: 'DAY_CHANGED' })
    expect(await moveRefusalIn(answer(409, { error: 'x', refusal: 'NOT_ABOVE' }))).toBeNull()
    expect(await moveRefusalIn(answer(409, null))).toBeNull()
    expect(await moveRefusalIn(new Response('<html>', { status: 409 }))).toBeNull()
    expect(await moveRefusalIn(answer(404, { refusal: 'NESTED' }))).toBeNull()
  })
})
