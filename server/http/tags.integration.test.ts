import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { Tag } from '../../shared/schemas/tag.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **His tags and ★, through the real routes** (FIELD-1D, migration 0036; D-593, D-594): Settings' create, rename,
 * recolour, archive and restore; a name once per account whatever its capitals; a card's whole set of tags; and the
 * star — neither of them a card edit, so no card's `updated_at` moves.
 */
const AT = '2026-10-18T18:00:00+03:30'
let clock = new Date(AT)

let temp: TempDb
let app: ReturnType<typeof createApp>
let made = 0

beforeEach(() => {
  temp = makeTempDb()
  made = 0
  clock = new Date(AT)
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++made).padStart(12, '0')}`,
  })
})
afterEach(() => {
  temp.cleanup()
})

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const send = (path: string, method: string, body: unknown) => app.request(path, json(method, body))

async function account(): Promise<string> {
  const response = await send('/api/accounts', 'POST', { name: 'Alpari demo', account_type: 'PROP', broker: 'FTMO', opened_on: '2026-09-01', initial_balance_minor: 1_000_000 })
  expect(response.status).toBe(201)
  return ((await response.json()) as { id: string }).id
}
async function note(accountId: string): Promise<Card> {
  const response = await send('/api/cards', 'POST', { account_id: accountId, kind: 'NOTE', day: '2026-10-18', occurred_at: AT, body: 'London open.' })
  expect(response.status).toBe(201)
  return (await response.json()) as Card
}
async function tag(accountId: string, name: string, more: Record<string, unknown> = {}): Promise<Tag> {
  const response = await send(`/api/accounts/${accountId}/tags`, 'POST', { name, colour: 'jade', emoji: null, ...more })
  expect(response.status, await response.clone().text()).toBe(201)
  return (await response.json()) as Tag
}
const tagsOf = async (accountId: string): Promise<Tag[]> => (await (await app.request(`/api/accounts/${accountId}/tags`)).json()) as Tag[]
const setTags = (cardId: string, ids: string[]) => send(`/api/cards/${cardId}/tags`, 'PUT', { tag_ids: ids })
const day = async (accountId: string) =>
  (await (await app.request(`/api/accounts/${accountId}/days/2026-10-18`)).json()) as { cards: Card[]; tags: Record<string, string[]>; tag_list: Tag[] }

describe('Settings → «برچسب‌ها»', () => {
  it('creates tags last in his order, renames, recolours and changes the emoji — and lists them', async () => {
    const id = await account()
    const news = await tag(id, 'news', { emoji: '📰' })
    const aplus = await tag(id, 'A+', { colour: 'gold' })
    expect([news.sort_order, aplus.sort_order]).toEqual([0, 1])
    expect(news).toMatchObject({ account_id: id, name: 'news', colour: 'jade', emoji: '📰', archived_at: null, created_at: AT })

    const renamed = await send(`/api/tags/${news.id}`, 'PATCH', { name: 'خبر', colour: 'blue', emoji: null })
    expect(renamed.status).toBe(200)
    expect(await tagsOf(id)).toEqual([{ ...news, name: 'خبر', colour: 'blue', emoji: null }, aplus])
  })

  it('holds a name once per account whatever its capitals — an archived one too — and lets another account use it', async () => {
    const id = await account()
    const news = await tag(id, 'News')
    expect((await send(`/api/accounts/${id}/tags`, 'POST', { name: 'nEWS', colour: 'clay', emoji: null })).status).toBe(400)
    await send(`/api/tags/${news.id}`, 'PATCH', { archived: true })
    const again = await send(`/api/accounts/${id}/tags`, 'POST', { name: 'news', colour: 'clay', emoji: null })
    expect(again.status).toBe(400)
    expect(await again.text()).toContain('archived')
    const other = await tag(id, 'revenge')
    const rename = await send(`/api/tags/${other.id}`, 'PATCH', { name: 'NEWS' })
    expect(rename.status).toBe(400)
    // Said in words, by the repository — not the table's UNIQUE reaching him raw.
    expect(await rename.text()).toContain('There is already a tag named News (archived)')
    await tag(await account(), 'news')
  })

  it('refuses a name over 20 characters, one with spaces around it, an empty one, a colour off the palette and a long emoji', async () => {
    const id = await account()
    for (const body of [
      { name: 'a'.repeat(21), colour: 'jade', emoji: null },
      { name: ' news', colour: 'jade', emoji: null },
      { name: '', colour: 'jade', emoji: null },
      { name: 'a\nb', colour: 'jade', emoji: null },
      { name: 'a\tb', colour: 'jade', emoji: null },
      { name: 'news', colour: 'red', emoji: null },
      { name: 'news', colour: 'jade', emoji: 'not an emoji' },
    ]) expect((await send(`/api/accounts/${id}/tags`, 'POST', body)).status, JSON.stringify(body)).toBe(400)
    expect(await tagsOf(id)).toEqual([])
    await tag(id, 'ب'.repeat(20))
  })

  it('archives and restores a tag, keeping when it was first archived on a second press — and never deletes one', async () => {
    const id = await account()
    const news = await tag(id, 'news')
    await send(`/api/tags/${news.id}`, 'PATCH', { archived: true })
    clock = new Date('2026-10-18T19:00:00+03:30')
    await send(`/api/tags/${news.id}`, 'PATCH', { archived: true })
    expect((await tagsOf(id))[0]?.archived_at).toBe(AT)
    await send(`/api/tags/${news.id}`, 'PATCH', { archived: false })
    expect((await tagsOf(id))[0]?.archived_at).toBeNull()
    expect((await app.request(`/api/tags/${news.id}`, { method: 'DELETE' })).status).toBe(404)
    expect((await send('/api/tags/00000000-0000-4000-8000-999999999999', 'PATCH', { archived: true })).status).toBe(404)
  })
})

describe('a card’s tags', () => {
  it('puts several on, takes some off, answers them in his order — and the day read carries them', async () => {
    const id = await account()
    const card = await note(id)
    const [a, b, c] = [await tag(id, 'a'), await tag(id, 'b'), await tag(id, 'c')]
    const put = await setTags(card.id, [c.id, a.id, b.id, a.id])
    expect(await put.json()).toEqual({ tag_ids: [a.id, b.id, c.id] })
    expect(await (await setTags(card.id, [b.id])).json()).toEqual({ tag_ids: [b.id] })

    const read = await day(id)
    expect(read.tags).toEqual({ [card.id]: [b.id] })
    expect(read.tag_list.map((one) => one.name)).toEqual(['a', 'b', 'c'])
  })

  it('keeps when a tag that stays was put on', async () => {
    const id = await account()
    const card = await note(id)
    const [a, b] = [await tag(id, 'a'), await tag(id, 'b')]
    await setTags(card.id, [a.id])
    clock = new Date('2026-10-18T19:00:00+03:30')
    await setTags(card.id, [a.id, b.id])
    expect(temp.db.prepare('SELECT tag_id, added_at FROM card_tags ORDER BY added_at').all()).toEqual([
      { tag_id: a.id, added_at: AT }, { tag_id: b.id, added_at: '2026-10-18T19:00:00+03:30' },
    ])
  })

  it('keeps an archived tag on the card that carries it, lets it be taken off, and refuses putting it on another', async () => {
    const id = await account()
    const [one, two] = [await note(id), await note(id)]
    const old = await tag(id, 'old')
    await setTags(one.id, [old.id])
    await send(`/api/tags/${old.id}`, 'PATCH', { archived: true })
    expect((await day(id)).tags[one.id]).toEqual([old.id])
    expect((await setTags(one.id, [old.id])).status).toBe(200)
    expect((await setTags(two.id, [old.id])).status).toBe(400)
    expect(await (await setTags(one.id, [])).json()).toEqual({ tag_ids: [] })
  })

  it('refuses another account’s tag and a card in the bin, writing nothing', async () => {
    const id = await account()
    const card = await note(id)
    const mine = await tag(id, 'mine')
    const theirs = await tag(await account(), 'theirs')
    expect((await setTags(card.id, [mine.id, theirs.id])).status).toBe(400)
    expect((await day(id)).tags).toEqual({})
    expect((await app.request(`/api/cards/${card.id}`, { method: 'DELETE' })).status).toBe(200)
    expect((await setTags(card.id, [mine.id])).status).toBe(404)
  })
})

describe('★', () => {
  it('stars and unstars a card with no card edit: updated_at stays as it was', async () => {
    const id = await account()
    const card = await note(id)
    const [a] = [await tag(id, 'a')]
    clock = new Date('2026-10-18T20:00:00+03:30')
    expect(await (await send(`/api/cards/${card.id}/starred`, 'PUT', { starred: true })).json()).toEqual({ starred: 1 })
    await setTags(card.id, [a.id])
    const read = (await day(id)).cards[0]
    expect(read).toMatchObject({ starred: 1, updated_at: card.updated_at })
    expect(await (await send(`/api/cards/${card.id}/starred`, 'PUT', { starred: false })).json()).toEqual({ starred: 0 })
  })

  it('is in no card save: a create or a patch naming it is refused', async () => {
    const id = await account()
    const card = await note(id)
    expect((await send(`/api/cards/${card.id}`, 'PATCH', { starred: 1 })).status).toBe(400)
    expect((await send('/api/cards', 'POST', { account_id: id, kind: 'NOTE', body: 'x', starred: 1 })).status).toBe(400)
  })

  it('is not set on a card in the bin, or one that does not exist', async () => {
    const id = await account()
    const card = await note(id)
    await app.request(`/api/cards/${card.id}`, { method: 'DELETE' })
    expect((await send(`/api/cards/${card.id}/starred`, 'PUT', { starred: true })).status).toBe(404)
    // And the bin's row is as it was: restored, it comes back unstarred (14e).
    expect(temp.db.prepare('SELECT starred FROM cards WHERE id = ?').get(card.id)).toEqual({ starred: 0 })
    expect((await send('/api/cards/00000000-0000-4000-8000-999999999999/starred', 'PUT', { starred: true })).status).toBe(404)
  })
})
