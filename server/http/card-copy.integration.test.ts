import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { isCopyable } from '../../shared/card-kinds/copy.ts'
import { CARD_KIND_LIST, CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { refOf } from '../../shared/card-ref/ref.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { exportJournal, takeBackup } from '../backup/export.ts'
import { restoreBackup } from '../backup/restore.ts'
import { setMovedTo } from '../repository/card-feed-place.ts'
import { listAllCardImages } from '../repository/card-images.ts'
import { createCard as insertCard, listAllCards } from '../repository/cards.ts'
import { insertCardOfKind } from '../test-support/card-of-kind.ts'
import { CARD_COLUMNS_OF_0025, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **Pasting a copied card, through the real HTTP surface with a real media directory underneath** (UX-4, D-469 …).
 *
 * What this file holds: a copy is a card of its own with **files of its own**, so destroying either card leaves the
 * other whole; nothing but an `#analysis` or a `#note` is taken; a paste that fails part-way leaves neither a row nor
 * a file; and a paste moves no balance, tally or P/L.
 *
 * Red-proofs, each run against this file alone (eight): the copy's rows pointed at the source's paths instead of new
 * ones; the `isCopyable` refusal left out (the four refusals, and only those); the cleanup of written files left out;
 * the rows written outside a transaction (the one case that holds it, alone); `copied_from_*` not written; the origin
 * carried from the source instead of written afresh (the copy-of-a-copy case, alone); the thumbnail not copied;
 * `occurredAtOn` replaced by the paste's own instant.
 */

let temp: TempDb
let app: ReturnType<typeof createApp>
let idCounter: number
/** Ids the next `newId()` calls must return instead of fresh ones — how a test forces a refused insert. */
let forcedIds: string[]

const AT = '2026-10-12T16:45:00+03:30'
const NOW = new Date(AT)
const WRITTEN_AT = '2026-10-09T09:41:07+03:30'

beforeEach(() => {
  temp = makeTempDb()
  idCounter = 0
  forcedIds = []
  app = createApp({
    db: temp.db,
    mediaRoot: temp.mediaRoot,
    dataRoot: temp.dataRoot,
    backupsRoot: temp.backupsRoot,
    now: () => NOW,
    newId: () => forcedIds.shift() ?? `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
  })
})

afterEach(() => {
  temp.cleanup()
})

/** The source 0029 seeds as `Claude`: since SET-1 a card names its AI by this id, and the copy carries the id. */
const CLAUDE = 'a15c0000-0000-4000-8000-000000000001'

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

async function account(name: string): Promise<{ id: string; name: string }> {
  const response = await app.request('/api/accounts', json('POST', { name, account_type: 'PROP', broker: 'FTMO', opened_on: '2026-09-01', initial_balance_minor: 1_000_000 }))
  expect(response.status).toBe(201)
  return (await response.json()) as { id: string; name: string }
}

async function card(accountId: string, more: Record<string, unknown> = {}): Promise<Card> {
  const body = { account_id: accountId, kind: 'ANALYSIS', day: '2026-10-09', occurred_at: WRITTEN_AT, timeframe: 'M15', body: 'Gold holding the Asia low.', ...more }
  const response = await app.request('/api/cards', json('POST', body))
  expect(response.status).toBe(201)
  return (await response.json()) as Card
}

/** One screenshot with its thumbnail, each with bytes of its own so a mixed-up copy would show. */
async function image(cardId: string, label: string): Promise<CardImage> {
  const form = new FormData()
  form.append('file', new File([new Uint8Array(Buffer.concat([PNG_BYTES, Buffer.from(label)]))], `${label}.png`, { type: 'image/png' }))
  form.append('thumb', new File([new Uint8Array(Buffer.from(`thumb of ${label}`))], 'thumb.webp', { type: 'image/webp' }))
  form.append('width', '1920')
  form.append('height', '1080')
  form.append('original_name', `${label}.png`)
  const response = await app.request(`/api/cards/${cardId}/images`, { method: 'POST', body: form })
  expect(response.status).toBe(201)
  return (await response.json()) as CardImage
}

const paste = (sourceId: string, accountId: string, day: string): Promise<Response> =>
  Promise.resolve(app.request(`/api/cards/${sourceId}/copy`, json('POST', { account_id: accountId, day })))

async function pasted(sourceId: string, accountId: string, day: string): Promise<{ card: Card; images: CardImage[] }> {
  const response = await paste(sourceId, accountId, day)
  expect(response.status).toBe(201)
  return (await response.json()) as { card: Card; images: CardImage[] }
}

async function destroy(cardId: string): Promise<void> {
  expect((await app.request(`/api/cards/${cardId}`, { method: 'DELETE' })).status).toBe(200)
  expect((await app.request(`/api/cards/${cardId}/permanent`, { method: 'DELETE' })).status).toBe(200)
}

const files = (): string[] => listFilesRecursively(temp.mediaRoot)
const bytesAt = (relativePath: string): Buffer => fs.readFileSync(path.join(temp.mediaRoot, relativePath))
const pathsOf = (images: readonly CardImage[]): string[] => images.flatMap((one) => [one.file_path, one.thumb_path ?? '']).sort()

/** An analysis marked as an AI's, with two screenshots, in account A on 10-09. */
async function sourceWithTwoImages() {
  const from = await account('Alpari demo')
  const to = await account('FTMO 100k')
  const source = await card(from.id, { author: 'AI', author_source_id: CLAUDE })
  const images = [await image(source.id, 'h4'), await image(source.id, 'm15')]
  return { from, to, source, images }
}

describe('POST /api/cards/:id/copy — a copy is a card of its own', () => {
  it('makes a new card in the other account on the day pasted to, with what the source said and where it came from', async () => {
    const { from, to, source } = await sourceWithTwoImages()

    const { card: copy } = await pasted(source.id, to.id, '2026-10-12')

    expect(copy).toEqual({
      ...source,
      id: copy.id,
      account_id: to.id,
      day: '2026-10-12',
      // The source's clock time and offset, on the day pasted to (owner's ruling, D-467).
      occurred_at: '2026-10-12T09:41:07+03:30',
      copied_from_account: from.name,
      copied_from_day: '2026-10-09',
      sort_index: 0,
      created_at: AT,
      updated_at: AT,
      ref: copy.ref, // a card of its own, so an id of its own (NOTE-1B, D-975)
    })
    expect(copy.id).not.toBe(source.id)
    expect(copy.ref).not.toBe(source.ref)
    expect(copy.ref).toBe(refOf(CARD_KINDS[copy.kind].refLetter, copy.id))
    expect(copy).toMatchObject({ body: 'Gold holding the Asia low.', timeframe: 'M15', author: 'AI', author_source_id: CLAUDE })
    expect(copy).toMatchObject({ mt5_ticket: null, from_plan_card_id: null, settles_card_id: null, deleted_at: null, balance_at_plan_minor: null })
    expect(listAllCards(temp.db).map((one) => one.id).sort()).toEqual([source.id, copy.id].sort())
  })

  it('gives every image a new row and new files: same bytes, same order and measurements, no path shared', async () => {
    const { to, source, images } = await sourceWithTwoImages()

    const { card: copy, images: copies } = await pasted(source.id, to.id, '2026-10-12')

    expect(copies).toHaveLength(2)
    copies.forEach((one, index) => {
      const original = images[index]
      if (original === undefined) throw new Error('fewer source images than copies')
      expect(one).toEqual({ ...original, id: one.id, card_id: copy.id, file_path: one.file_path, thumb_path: one.thumb_path, created_at: AT })
      expect(one.id).not.toBe(original.id)
      expect(path.extname(one.file_path)).toBe('.png')
      expect(path.extname(one.thumb_path ?? '')).toBe('.webp')
      // Filed under the month of the paste, like its `created_at` — not under the source's.
      expect(one.file_path.startsWith('2026/10/')).toBe(true)
      expect(bytesAt(one.file_path).equals(bytesAt(original.file_path))).toBe(true)
      expect(bytesAt(one.thumb_path ?? '').equals(bytesAt(original.thumb_path ?? ''))).toBe(true)
    })
    expect(bytesAt(copies[0]?.file_path ?? '').equals(bytesAt(copies[1]?.file_path ?? ''))).toBe(false)
    expect(pathsOf(copies).filter((one) => pathsOf(images).includes(one))).toEqual([])
    expect(files()).toEqual([...pathsOf(images), ...pathsOf(copies)].sort())
    expect(listAllCardImages(temp.db)).toHaveLength(4)
  })

  /** His test 1: delete the source — and let the fifteen seconds run out — and the copy still has both images. */
  it('keeps the copy whole when the source is destroyed: its files stay, the media route serves both, a backup still writes', async () => {
    const { to, source, images } = await sourceWithTwoImages()
    const { card: copy, images: copies } = await pasted(source.id, to.id, '2026-10-12')

    await destroy(source.id)

    expect(files()).toEqual(pathsOf(copies))
    for (const one of copies) {
      const served = await app.request(`/media/${one.file_path}`)
      expect(served.status).toBe(200)
      expect(Buffer.from(await served.arrayBuffer()).equals(bytesAt(one.file_path))).toBe(true)
      expect((await app.request(`/media/${one.thumb_path ?? ''}`)).status).toBe(200)
    }
    const day = (await (await app.request(`/api/accounts/${to.id}/days/2026-10-12`)).json()) as { cards: Card[]; images: Record<string, CardImage[]> }
    expect(day.cards.map((one) => one.id)).toEqual([copy.id])
    expect(day.images[copy.id]).toEqual(copies)
    // A row whose file is gone makes every backup throw (`writeBackup`): this one has every file it names.
    expect(() => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW)).not.toThrow()
    expect(pathsOf(images).some((one) => fs.existsSync(path.join(temp.mediaRoot, one)))).toBe(false)
  })

  it('keeps the source whole when the copy is destroyed', async () => {
    const { to, source, images } = await sourceWithTwoImages()
    const { card: copy } = await pasted(source.id, to.id, '2026-10-12')

    await destroy(copy.id)

    expect(files()).toEqual(pathsOf(images))
    expect(listAllCardImages(temp.db).map((one) => one.id).sort()).toEqual(images.map((one) => one.id).sort())
    expect(listAllCards(temp.db).map((one) => one.id)).toEqual([source.id])
  })

  /** Rule 5: whatever removes rows removes their files in the same operation — the copy's included, and only those. */
  it('leaves no orphan file when the account it was pasted into is deleted', async () => {
    const { to, source, images } = await sourceWithTwoImages()
    await pasted(source.id, to.id, '2026-10-12')

    expect((await app.request(`/api/accounts/${to.id}`, { method: 'DELETE' })).status).toBe(200)

    expect(files()).toEqual(pathsOf(images))
    expect(listAllCardImages(temp.db)).toHaveLength(2)
  })

  it('copies a card with no images, and a note', async () => {
    const from = await account('Alpari demo')
    const note = await card(from.id, { kind: 'NOTE', timeframe: undefined, body: 'تمرکز پایین بود.' })

    const { card: copy, images } = await pasted(note.id, from.id, '2026-10-10')

    expect(images).toEqual([])
    expect(copy).toMatchObject({ kind: 'NOTE', body: 'تمرکز پایین بود.', timeframe: null, author: null, author_source_id: null, day: '2026-10-10' })
    expect(files()).toEqual([])
  })

  it('pastes onto the same account and day as a second card, after the first', async () => {
    const { from, source } = await sourceWithTwoImages()

    const { card: copy } = await pasted(source.id, from.id, source.day)

    expect(copy).toMatchObject({ account_id: from.id, day: source.day, occurred_at: source.occurred_at, sort_index: source.sort_index + 1 })
    expect(copy).toMatchObject({ copied_from_account: from.name, copied_from_day: source.day })
  })

  // FEED-MOVE-1 (D-1179): where he moved a card to is that card's, in that day's list.
  it('stands at its own time, whatever place he moved its source to', async () => {
    const { from, source } = await sourceWithTwoImages()
    expect(setMovedTo(temp.db, source.id, { at: '2026-10-09T01:00:00.000Z', index: 2.5 })).toBe(true)
    const { card: copy } = await pasted(source.id, from.id, source.day)
    expect(copy).toMatchObject({ occurred_at: source.occurred_at, moved_to_at: null, moved_to_index: null })
  })

  it('names the card it was copied from, when that card was itself a copy', async () => {
    const { to, source } = await sourceWithTwoImages()
    const third = await account('Personal')
    const { card: first } = await pasted(source.id, to.id, '2026-10-12')

    const { card: second } = await pasted(first.id, third.id, '2026-10-13')

    expect(second).toMatchObject({ copied_from_account: to.name, copied_from_day: '2026-10-12', author: 'AI', author_source_id: CLAUDE })
    expect(files()).toHaveLength(12)
  })
})

describe('POST /api/cards/:id/copy — what it refuses, leaving nothing behind', () => {
  /**
   * **No card that carries money, a link or a ticket can be copied** — his test 4. Every kind the registry does not
   * call copyable, so a seventh kind is covered the day it is registered.
   */
  it.each(CARD_KIND_LIST.filter((kind) => !isCopyable(kind.id)).map((kind) => [kind.hashtag, kind] as const))('refuses a %s card', async (hashtag, kind) => {
    const from = await account('Alpari demo')
    // A #live is written with the trade it is a moment of (0057) — the journal holds exactly those before the paste.
    const source = insertCardOfKind(temp.db, from.id, kind)
    const before = listAllCards(temp.db).map((one) => one.id)
    expect(before).toContain(source.id)

    const response = await paste(source.id, from.id, '2026-10-12')

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: `a ${hashtag} card cannot be copied` })
    expect(listAllCards(temp.db).map((one) => one.id)).toEqual(before)
  })

  it('names the five kinds that cannot be copied, so the list above is not empty by accident', () => {
    expect(CARD_KIND_LIST.filter((kind) => !isCopyable(kind.id)).map((kind) => kind.hashtag)).toEqual(['#plan', '#trade', '#result', '#balance', '#live'])
  })

  it('answers 404 for a deleted card, a destroyed one, and one that never was', async () => {
    const { to, source } = await sourceWithTwoImages()
    const before = files()
    expect((await app.request(`/api/cards/${source.id}`, { method: 'DELETE' })).status).toBe(200)

    expect((await paste(source.id, to.id, '2026-10-12')).status).toBe(404)
    expect((await paste('99999999-0000-4000-8000-000000000000', to.id, '2026-10-12')).status).toBe(404)

    expect(files()).toEqual(before)
    expect(listAllCards(temp.db)).toHaveLength(1)
  })

  it('refuses an account that is not in the journal, a day that is not a day, and a body that names a column', async () => {
    const { to, source } = await sourceWithTwoImages()
    const before = files()

    const unknown = await paste(source.id, '99999999-0000-4000-8000-000000000000', '2026-10-12')
    expect(unknown.status).toBe(400)
    expect(await unknown.json()).toEqual({ error: 'that account is no longer in the journal' })
    expect((await paste(source.id, to.id, '2026-02-30')).status).toBe(400)
    const forged = await app.request(`/api/cards/${source.id}/copy`, json('POST', { account_id: to.id, day: '2026-10-12', body: 'not his words' }))
    expect(forged.status).toBe(400)

    expect(files()).toEqual(before)
    expect(listAllCards(temp.db)).toHaveLength(1)
  })

  it('refuses a source whose image file is missing from disk, with no new row and no stray file', async () => {
    const { to, source, images } = await sourceWithTwoImages()
    // The second image's file is gone: by then the first image's two copies are already written.
    fs.rmSync(path.join(temp.mediaRoot, images[1]?.file_path ?? ''))
    const before = files()

    const response = await paste(source.id, to.id, '2026-10-12')

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'an image of that card is missing from disk, so the card was not copied' })
    expect(files()).toEqual(before)
    expect(listAllCards(temp.db)).toHaveLength(1)
    expect(listAllCardImages(temp.db)).toHaveLength(2)
  })

  /** The row is refused after every file is written — an id already taken — and the files go before the error leaves. */
  it('unlinks every file it wrote when the rows are refused, and writes none of them', async () => {
    const { to, source } = await sourceWithTwoImages()
    const before = files()
    forcedIds = [source.id]

    const response = await paste(source.id, to.id, '2026-10-12')

    expect(response.status).toBe(400)
    expect(files()).toEqual(before)
    expect(listAllCards(temp.db)).toHaveLength(1)
    expect(listAllCardImages(temp.db)).toHaveLength(2)
  })

  /** One transaction: a second image whose row is refused takes the card and the first image's row back with it. */
  it('writes the card and its image rows together or not at all', async () => {
    const { to, source } = await sourceWithTwoImages()
    const before = files()
    // Nothing in the app can refuse one image row of a copy and not the other, so the table is made to.
    temp.db.exec("CREATE TEMP TRIGGER refuse_the_second_image BEFORE INSERT ON card_images WHEN NEW.sort_index = 1 BEGIN SELECT RAISE(ABORT, 'refused by the test'); END")

    const response = await paste(source.id, to.id, '2026-10-12')

    expect(response.status).toBe(400)
    expect(files()).toEqual(before)
    expect(listAllCards(temp.db).map((one) => one.id)).toEqual([source.id])
    expect(listAllCardImages(temp.db)).toHaveLength(2)
  })

  /**
   * A new id that is somehow an old one would name a file already on disk. The copy stops rather than write over it,
   * and its cleanup unlinks only what this paste wrote — never the file that was there first.
   */
  it('never writes over, or unlinks, a stored file that was already there', async () => {
    const { to, source, images } = await sourceWithTwoImages()
    const first = images[0]
    if (first === undefined) throw new Error('no source image')
    const before = files()
    const bytesBefore = bytesAt(first.file_path)
    forcedIds = ['00000000-0000-4000-8000-0000000000aa', '00000000-0000-4000-8000-0000000000bb', first.id]

    const response = await paste(source.id, to.id, '2026-10-12')

    expect(response.status).toBe(500)
    expect(files()).toEqual(before)
    expect(bytesAt(first.file_path).equals(bytesBefore)).toBe(true)
    expect(listAllCards(temp.db).map((one) => one.id)).toEqual([source.id])
  })
})

describe('what a copy can and cannot be told afterwards', () => {
  it('lets him unmark the AI and edit the copy, and never rewrite where it came from', async () => {
    const { from, to, source } = await sourceWithTwoImages()
    const { card: copy } = await pasted(source.id, to.id, '2026-10-12')

    const forged = await app.request(`/api/cards/${copy.id}`, json('PATCH', { copied_from_account: 'Somewhere else' }))
    expect(forged.status).toBe(400)
    const created = await app.request('/api/cards', json('POST', { account_id: to.id, kind: 'NOTE', copied_from_account: 'x', copied_from_day: '2026-10-09' }))
    expect(created.status).toBe(400)
    // AI → mine with the label left behind: refused in words, a 400 and never the table's CHECK as a 500.
    const half = await app.request(`/api/cards/${copy.id}`, json('PATCH', { author: null }))
    expect(half.status).toBe(400)

    const mine = await app.request(`/api/cards/${copy.id}`, json('PATCH', { author: null, author_source_id: null, body: 'Rewritten.' }))
    expect(mine.status).toBe(200)
    expect(await mine.json()).toMatchObject({ author: null, author_source_id: null, body: 'Rewritten.', copied_from_account: from.name, copied_from_day: '2026-10-09' })
    // The source is another card: nothing done to the copy reaches it.
    expect(listAllCards(temp.db).find((one) => one.id === source.id)).toEqual(source)
  })
})

describe('a paste moves no money', () => {
  /** Every figure a day and the account list derive, read before and after — only the card list may differ. */
  it('leaves the balance, the running balances and the day’s loss figures exactly as they were, in both accounts', async () => {
    const { from, to, source } = await sourceWithTwoImages()
    for (const one of [from, to]) {
      const trade = insertCard(temp.db, makeTradeCard(one.id, { day: '2026-10-12', commission_minor: -700, swap_minor: 0, mt5_ticket: `DEAL:${one === from ? '1' : '2'}00` }), { by: 'owner' })
      insertCard(temp.db, makeResultCard(one.id, { day: '2026-10-12', loss_minor: 18_937, settles_card_id: trade.id, sort_index: 1 }), { by: 'owner' })
    }
    const figures = async () => {
      const read = async (url: string): Promise<Record<string, unknown>> => (await (await app.request(url)).json()) as Record<string, unknown>
      const days = await Promise.all([from, to].map((one) => read(`/api/accounts/${one.id}/days/2026-10-12`)))
      const months = await Promise.all([from, to].map((one) => read(`/api/accounts/${one.id}/months/2026-10`)))
      return {
        accounts: await (await app.request('/api/accounts')).json(),
        days: days.map((one) => Object.fromEntries(Object.entries(one).filter(([key]) => key !== 'cards' && key !== 'images'))),
        balances: months.map((month) => month.balance_minor),
      }
    }
    const before = await figures()
    expect(before.balances).toEqual([980_363, 980_363])

    await pasted(source.id, to.id, '2026-10-12')
    await pasted(source.id, from.id, '2026-10-12')

    expect(await figures()).toEqual(before)
  })
})

describe('a copy across a backup and a restore', () => {
  it('comes back with its rows, its author, its origin and its files — and what changed after the backup is gone', async () => {
    const { to, source, images } = await sourceWithTwoImages()
    const { card: copy, images: copies } = await pasted(source.id, to.id, '2026-10-12')
    const exported = exportJournal(temp.db, NOW)
    expect(exported.cards.find((one) => one.id === copy.id)).toEqual(copy)
    const name = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup.name

    await destroy(copy.id)
    expect(files()).toEqual(pathsOf(images))

    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)

    expect(listAllCards(temp.db).find((one) => one.id === copy.id)).toEqual(copy)
    expect(listAllCardImages(temp.db).filter((one) => one.card_id === copy.id)).toEqual(copies)
    expect(files()).toEqual([...pathsOf(images), ...pathsOf(copies)].sort())
    for (const one of copies) expect(bytesAt(one.file_path).byteLength).toBeGreaterThan(PNG_BYTES.byteLength)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('reads a backup from before 0025, whose cards have none of the four, as his own and not copied', async () => {
    const from = await account('Alpari demo')
    const written = await card(from.id)
    const journal = exportJournal(temp.db, NOW)
    const before0025 = { ...journal, cards: journal.cards.map((one) => Object.fromEntries(Object.entries(one).filter(([column]) => !CARD_COLUMNS_OF_0025.includes(column)))) }
    expect(Object.keys(before0025.cards[0] ?? {})).not.toContain('author')

    const parsed = BackupSchema.parse(before0025)

    expect(parsed.cards).toEqual([written])
    expect(parsed.cards[0]).toMatchObject({ author: null, author_source_id: null, copied_from_account: null, copied_from_day: null })
  })
})
