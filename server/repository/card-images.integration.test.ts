import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createAccount } from './accounts.ts'
import {
  countImagesByCard,
  createCardImage,
  deleteCardImage,
  getCardImage,
  listImagesByCard,
} from './card-images.ts'
import { createCard } from './cards.ts'
import { makeAccount, makeCard, makeImage } from '../test-support/fixtures.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'

let temp: TempDb
let cardId: string

/** Write the file a row claims exists, so deletion can be checked against a real disk. */
function writeMediaFile(mediaRoot: string, relativePath: string): void {
  const absolute = path.join(mediaRoot, relativePath)
  fs.mkdirSync(path.dirname(absolute), { recursive: true })
  fs.writeFileSync(absolute, 'not really a png')
}

beforeEach(() => {
  temp = makeTempDb()
  const account = makeAccount()
  createAccount(temp.db, account)
  const card = makeCard(account.id)
  createCard(temp.db, card, { by: 'owner' })
  cardId = card.id
})

afterEach(() => {
  temp.cleanup()
})

describe('createCardImage / listImagesByCard', () => {
  it('round-trips every column unchanged', () => {
    const image = makeImage(cardId)
    createCardImage(temp.db, image, { by: 'owner' })
    expect(getCardImage(temp.db, image.id)).toEqual(image)
  })

  it('lists a card’s images in sort order', () => {
    const third = makeImage(cardId, { sort_index: 2 })
    const first = makeImage(cardId, { sort_index: 0 })
    const second = makeImage(cardId, { sort_index: 1 })
    createCardImage(temp.db, third, { by: 'owner' })
    createCardImage(temp.db, first, { by: 'owner' })
    createCardImage(temp.db, second, { by: 'owner' })

    expect(listImagesByCard(temp.db, cardId).map((image) => image.id)).toEqual([
      first.id,
      second.id,
      third.id,
    ])
  })

  it('refuses an image whose card does not exist — the foreign key is live', () => {
    expect(() => createCardImage(temp.db, makeImage(makeCard('x').id), { by: 'owner' })).toThrow(/FOREIGN KEY/)
  })
})

/**
 * What a delete confirmation states (SPEC.md §5). The number is zero for every card until day 8
 * makes images creatable from the UI — but it is a real query today, so the sentence the user
 * reads is correct now and still correct then, with no edit to the dialog.
 */
describe('countImagesByCard', () => {
  it('counts this card’s images and nobody else’s', () => {
    const account = makeAccount()
    createAccount(temp.db, account)
    const sibling = makeCard(account.id)
    createCard(temp.db, sibling, { by: 'owner' })

    for (const index of [0, 1, 2]) createCardImage(temp.db, makeImage(cardId, { sort_index: index }), { by: 'owner' })
    createCardImage(temp.db, makeImage(sibling.id), { by: 'owner' })

    expect(countImagesByCard(temp.db, cardId)).toBe(3)
    expect(countImagesByCard(temp.db, sibling.id)).toBe(1)
  })

  it('is zero for a card with no images, and for a card that does not exist', () => {
    expect(countImagesByCard(temp.db, cardId)).toBe(0)
    expect(countImagesByCard(temp.db, makeCard('x').id)).toBe(0)
  })

  it('drops back to zero once the images are deleted', () => {
    const image = makeImage(cardId)
    createCardImage(temp.db, image, { by: 'owner' })
    expect(countImagesByCard(temp.db, cardId)).toBe(1)

    deleteCardImage(temp.db, temp.mediaRoot, image.id, { by: 'owner' }, '2026-01-01T00:00:00.000Z')
    expect(countImagesByCard(temp.db, cardId)).toBe(0)
  })
})

describe('deleteCardImage', () => {
  it('removes the row, the file and the thumbnail, and re-indexes the siblings with no gap', () => {
    const images = [0, 1, 2].map((index) => makeImage(cardId, { sort_index: index }))
    for (const image of images) {
      createCardImage(temp.db, image, { by: 'owner' })
      writeMediaFile(temp.mediaRoot, image.file_path)
      writeMediaFile(temp.mediaRoot, image.thumb_path ?? '')
    }
    expect(listFilesRecursively(temp.mediaRoot)).toHaveLength(6)

    const [first, middle, last] = images
    expect(deleteCardImage(temp.db, temp.mediaRoot, middle!.id, { by: 'owner' }, '2026-01-01T00:00:00.000Z')).toBe(true)

    // The row is gone, both of its files are gone, and the survivors keep their files.
    expect(getCardImage(temp.db, middle!.id)).toBeNull()
    const remaining = listFilesRecursively(temp.mediaRoot)
    expect(remaining).toHaveLength(4)
    expect(remaining).not.toContain(middle!.file_path)
    expect(remaining).toContain(first!.file_path)

    // 0,1 with no hole where the middle one was.
    expect(listImagesByCard(temp.db, cardId).map((image) => [image.id, image.sort_index])).toEqual([
      [first!.id, 0],
      [last!.id, 1],
    ])
  })

  it('re-indexes only the images of that card', () => {
    const otherCard = makeCard(makeAccount().id)
    const account = makeAccount()
    createAccount(temp.db, account)
    const sibling = makeCard(account.id)
    createCard(temp.db, sibling, { by: 'owner' })
    void otherCard

    const mine = [0, 1].map((index) => makeImage(cardId, { sort_index: index }))
    for (const image of mine) createCardImage(temp.db, image, { by: 'owner' })

    const theirs = makeImage(sibling.id, { sort_index: 7 })
    createCardImage(temp.db, theirs, { by: 'owner' })

    deleteCardImage(temp.db, temp.mediaRoot, mine[0]!.id, { by: 'owner' }, '2026-01-01T00:00:00.000Z')

    expect(getCardImage(temp.db, theirs.id)?.sort_index).toBe(7)
  })

  it('tolerates a file that is already missing — the crash-between-steps case', () => {
    const image = makeImage(cardId)
    createCardImage(temp.db, image, { by: 'owner' })
    // No file on disk at all: this is what a crash between "rows deleted" and "files unlinked"
    // leaves behind. Cleaning up must not throw.
    expect(deleteCardImage(temp.db, temp.mediaRoot, image.id, { by: 'owner' }, '2026-01-01T00:00:00.000Z')).toBe(true)
    expect(getCardImage(temp.db, image.id)).toBeNull()
  })

  it('returns false for an image that does not exist', () => {
    expect(deleteCardImage(temp.db, temp.mediaRoot, makeImage(cardId).id, { by: 'owner' }, '2026-01-01T00:00:00.000Z')).toBe(false)
  })
})
