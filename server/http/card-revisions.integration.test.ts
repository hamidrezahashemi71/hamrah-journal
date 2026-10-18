import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { REVISION_HEADER } from '../../shared/card-revisions/header.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import type { CardRevision } from '../../shared/schemas/card-revision.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A card's history through the real routes** (FIELD-1E, D-602, D-604, D-606): the form's create and patch answer
 * with their revision in `Hamrah-Revision`, and a save's uploads and removals that send it back join it — so a new card
 * pasted with two screenshots is still only its revision 0; an upload with no id gets a revision of its own; the day
 * read says how many edits each card has, and the history is read newest first.
 */
const AT = '2026-10-18T18:00:00+03:30'
let temp: TempDb
let app: ReturnType<typeof createApp>
let made = 0

beforeEach(() => {
  temp = makeTempDb()
  made = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(AT),
    newId: () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
  })
})
afterEach(() => {
  temp.cleanup()
})

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const revisionOf = (response: Response): string | null => response.headers.get(REVISION_HEADER)

async function account(): Promise<string> {
  const response = await app.request('/api/accounts', json('POST', { name: 'Alpari demo', account_type: 'PROP', broker: 'FTMO', opened_on: '2026-09-01', initial_balance_minor: 1_000_000 }))
  return ((await response.json()) as { id: string }).id
}
async function upload(cardId: string, revision: string | null, name = 'chart.png'): Promise<Response> {
  const form = new FormData()
  form.append('file', new File([new Uint8Array(PNG)], name, { type: 'image/png' }))
  form.append('original_name', name)
  if (revision !== null) form.append('revision_id', revision)
  return app.request(`/api/cards/${cardId}/images`, { method: 'POST', body: form })
}
const revisions = async (cardId: string): Promise<CardRevision[]> => (await (await app.request(`/api/cards/${cardId}/revisions`)).json()) as CardRevision[]
const dayRead = async (accountId: string) =>
  (await (await app.request(`/api/accounts/${accountId}/days/2026-10-18`)).json()) as { cards: Card[]; revision_counts: Record<string, number> }

describe('one save, one revision (owner’s answer to Q2)', () => {
  it('a new card pasted with two screenshots is only its revision 0 — by hand, its images inside it', async () => {
    const id = await account()
    const created = await app.request('/api/cards', json('POST', { account_id: id, kind: 'ANALYSIS', day: '2026-10-18', body: 'Asia high swept.' }))
    expect(created.status).toBe(201)
    const card = (await created.json()) as Card
    const revision = revisionOf(created)
    expect(revision).not.toBeNull()

    const first = await upload(card.id, revision, 'one.png')
    expect(revisionOf(first)).toBe(revision)
    await upload(card.id, revisionOf(first), 'two.png')

    const [creation, ...rest] = await revisions(card.id)
    expect(rest).toEqual([])
    expect(creation).toMatchObject({ seq: 0, actor: 'owner' })
    expect(creation?.images_added.map((image) => image.name)).toEqual(['one.png', 'two.png'])
    expect((await dayRead(id)).revision_counts).toEqual({})
  })

  it('a patch answers with the revision it wrote; one that changed nothing names none, and its first image starts one', async () => {
    const id = await account()
    const card = (await (await app.request('/api/cards', json('POST', { account_id: id, kind: 'NOTE', day: '2026-10-18', body: 'tired' }))).json()) as Card

    const edited = await app.request(`/api/cards/${card.id}`, json('PATCH', { body: 'tired — stopping for today' }))
    expect(edited.status).toBe(200)
    const revision = revisionOf(edited)
    expect(revision).not.toBeNull()

    const unchanged = await app.request(`/api/cards/${card.id}`, json('PATCH', { body: 'tired — stopping for today' }))
    expect(unchanged.status).toBe(200)
    expect(revisionOf(unchanged)).toBeNull()

    const pasted = await upload(card.id, revisionOf(unchanged))
    expect(revisionOf(pasted)).not.toBe(revision)
    const image = (await pasted.json()) as CardImage
    // The removal of the same save joins the revision the upload started.
    const removed = await app.request(`/api/images/${image.id}?revision_id=${String(revisionOf(pasted))}`, { method: 'DELETE' })
    expect(revisionOf(removed)).toBe(revisionOf(pasted))

    const listed = await revisions(card.id)
    expect(listed.map((one) => one.seq)).toEqual([2, 1, 0])
    expect(listed[0]).toMatchObject({ images_added: [{ name: 'chart.png' }], images_removed: [{ name: 'chart.png' }] })
    expect(listed[1]).toMatchObject({ actor: 'owner', changes: [{ field: 'body', from: 'tired', to: 'tired — stopping for today' }] })
    expect((await dayRead(id)).revision_counts).toEqual({ [card.id]: 2 })
  })

  it('an upload naming no revision — a phone, an older page — or one that does not read, gets a revision of its own', async () => {
    const id = await account()
    const created = await app.request('/api/cards', json('POST', { account_id: id, kind: 'ANALYSIS', day: '2026-10-18' }))
    const card = (await created.json()) as Card
    await upload(card.id, null)
    await upload(card.id, 'not-an-id')
    expect((await revisions(card.id)).map((one) => one.seq)).toEqual([2, 1, 0])
  })
})

describe('reading a history', () => {
  it('is a 404 for a card in the bin, as every card read is', async () => {
    const id = await account()
    const card = (await (await app.request('/api/cards', json('POST', { account_id: id, kind: 'NOTE', day: '2026-10-18', body: 'x' }))).json()) as Card
    expect((await app.request(`/api/cards/${card.id}`, { method: 'DELETE' })).status).toBe(200)
    expect((await app.request(`/api/cards/${card.id}/revisions`)).status).toBe(404)
  })
})
