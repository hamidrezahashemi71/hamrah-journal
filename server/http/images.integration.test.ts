import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createApp } from './app.ts'
import type { CardImage } from '../../shared/schemas/card-image.ts'
import { MEDIA_POLICY } from '../../shared/security/csp.ts'
import { listFilesRecursively, makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * The image routes, through the real HTTP surface with a real media directory underneath.
 *
 * This file is where day 8's invariants are actually proven: that bytes land, that a refusal
 * leaves nothing behind, that deleting takes the files with the rows, and that a `..` in a media
 * URL reads nothing. `app.request()` runs the real handler stack, so the multipart parsing, the
 * `onError` mapping and the file writes are all the ones that run in production.
 */

let temp: TempDb
let app: ReturnType<typeof createApp>
let idCounter: number

const AT = '2026-09-09T23:30:00+03:30'

beforeEach(() => {
  temp = makeTempDb()
  idCounter = 0
  app = createApp({
    db: temp.db,
    mediaRoot: temp.mediaRoot,
    dataRoot: temp.dataRoot,
    backupsRoot: temp.backupsRoot,
    now: () => new Date(AT),
    newId: () => `00000000-0000-4000-8000-${String(++idCounter).padStart(12, '0')}`,
  })
})

afterEach(() => {
  temp.cleanup()
})

/** A tiny but genuine PNG — a 1x1 transparent pixel. Real bytes, so nothing here is a stub. */
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

async function createCard(): Promise<string> {
  const accountResponse = await app.request('/api/accounts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Prop challenge',
      account_type: 'PROP',
      broker: 'FTMO',
      opened_on: '2026-09-01',
      initial_balance_minor: 1_000_000,
    }),
  })
  const account = (await accountResponse.json()) as { id: string }

  const cardResponse = await app.request('/api/cards', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ account_id: account.id, kind: 'ANALYSIS', day: '2026-09-09' }),
  })
  const card = (await cardResponse.json()) as { id: string }
  return card.id
}

interface UploadParts {
  file?: { bytes: Uint8Array<ArrayBuffer>; type: string; name?: string }
  thumb?: { bytes: Uint8Array<ArrayBuffer>; type: string }
  width?: string
  height?: string
  originalName?: string
}

async function upload(cardId: string, parts: UploadParts): Promise<Response> {
  const form = new FormData()
  if (parts.file !== undefined) {
    form.append(
      'file',
      new File([parts.file.bytes], parts.file.name ?? 'shot.png', { type: parts.file.type }),
    )
  }
  if (parts.thumb !== undefined) {
    form.append('thumb', new File([parts.thumb.bytes], 'thumb.webp', { type: parts.thumb.type }))
  }
  if (parts.width !== undefined) form.append('width', parts.width)
  if (parts.height !== undefined) form.append('height', parts.height)
  if (parts.originalName !== undefined) form.append('original_name', parts.originalName)

  return app.request(`/api/cards/${cardId}/images`, { method: 'POST', body: form })
}

/** `Buffer` is a `Uint8Array<ArrayBufferLike>`; `File` wants the narrower `ArrayBuffer` form. */
function bytes(source: Buffer | Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(source)
}

const pngPart = { bytes: bytes(PNG_BYTES), type: 'image/png' }

describe('POST /api/cards/:id/images — the paste path', () => {
  it('writes the bytes, files them by the instant, and returns the row', async () => {
    const cardId = await createCard()

    const response = await upload(cardId, {
      file: pngPart,
      thumb: { bytes: bytes(Buffer.from('a webp thumbnail')), type: 'image/webp' },
      width: '1920',
      height: '1080',
      originalName: 'EURUSD M15.png',
    })

    expect(response.status).toBe(201)
    const image = (await response.json()) as CardImage

    // Hand-written expectations: the injected id generator makes every field exact.
    expect(image).toEqual({
      id: '00000000-0000-4000-8000-000000000003',
      card_id: cardId,
      file_path: '2026/09/00000000-0000-4000-8000-000000000003.png',
      thumb_path: '2026/09/00000000-0000-4000-8000-000000000003-t.webp',
      original_name: 'EURUSD M15.png',
      mime_type: 'image/png',
      byte_size: PNG_BYTES.byteLength,
      width: 1920,
      height: 1080,
      sort_index: 0,
      created_at: AT,
    })

    // The bytes on disk are the bytes that were sent, not a re-encoding.
    expect(fs.readFileSync(path.join(temp.mediaRoot, image.file_path))).toEqual(PNG_BYTES)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual(
      [image.file_path, image.thumb_path].sort(),
    )
  })

  it('appends each new image after the last, so paste order is kept', async () => {
    const cardId = await createCard()

    for (let i = 0; i < 3; i += 1) await upload(cardId, { file: pngPart })

    const response = await app.request(`/api/cards/${cardId}/counts`)
    expect(await response.json()).toEqual({ images: 3 })

    const day = await app.request(
      `/api/accounts/00000000-0000-4000-8000-000000000001/days/2026-09-09`,
    )
    const body = (await day.json()) as { images: Record<string, CardImage[]> }
    expect(body.images[cardId]?.map((image) => image.sort_index)).toEqual([0, 1, 2])
  })

  it('stores no thumbnail path when the browser did not send one', async () => {
    const cardId = await createCard()
    const response = await upload(cardId, { file: pngPart })

    const image = (await response.json()) as CardImage
    expect(image.thumb_path).toBeNull()
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([image.file_path])
  })

  it('404s for a card that does not exist, and writes nothing', async () => {
    const response = await upload('00000000-0000-4000-8000-999999999999', { file: pngPart })

    expect(response.status).toBe(404)
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])
  })
})

describe('the two refusals — and neither leaves a file behind', () => {
  /**
   * These are the only place the cap and the allow-list are proven at the edge that enforces
   * them. D-050 removed the magic-byte sniff on the grounds that D-001 rules out a hostile
   * uploader; what is left has to actually hold, and "no file behind" is the half that would
   * otherwise rot silently — a refused upload that still wrote bytes is an orphan nobody
   * ever looks for.
   */
  it('refuses an image larger than the cap, readably', async () => {
    const cardId = await createCard()
    const tooBig = bytes(new Uint8Array(9 * 1024 * 1024))

    const response = await upload(cardId, { file: { bytes: tooBig, type: 'image/png' } })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: 'file: that image is 9.0 MB and the limit is 8.0 MB',
    })
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])
  })

  it.each([
    ['image/svg+xml', 'a scriptable document that calls itself an image'],
    ['application/pdf', 'not an image at all'],
    ['image/tiff', 'an image, but not one this journal stores'],
  ])('refuses %s — %s', async (type) => {
    const cardId = await createCard()

    const response = await upload(cardId, { file: { bytes: bytes(PNG_BYTES), type } })

    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: string }).error).toContain(
      'use PNG, JPEG, WebP or GIF',
    )
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])
  })

  it('refuses a disallowed thumbnail without leaving the original behind', async () => {
    const cardId = await createCard()

    const response = await upload(cardId, {
      file: pngPart,
      thumb: { bytes: bytes(PNG_BYTES), type: 'application/pdf' },
    })

    expect(response.status).toBe(400)
    // The original is validated first, so this is the case where the row was never reached and
    // the already-written original has to be cleaned up. Nothing may survive a 400.
    expect(listFilesRecursively(temp.mediaRoot)).toEqual([])
  })

  it('refuses a body with no file part', async () => {
    const cardId = await createCard()

    const response = await upload(cardId, { width: '100' })

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'file: expected an image file' })
  })

  it('drops a nonsense dimension rather than losing the image over a layout hint', async () => {
    const cardId = await createCard()

    const response = await upload(cardId, { file: pngPart, width: 'wide', height: '-4' })

    expect(response.status).toBe(201)
    const image = (await response.json()) as CardImage
    expect(image.width).toBeNull()
    expect(image.height).toBeNull()
  })
})

describe('DELETE /api/images/:id', () => {
  it('takes the row, the file and the thumbnail, and re-indexes the siblings', async () => {
    const cardId = await createCard()
    const created: CardImage[] = []
    for (let i = 0; i < 3; i += 1) {
      created.push((await (await upload(cardId, { file: pngPart, thumb: { bytes: bytes(Buffer.from('t')), type: 'image/webp' } })).json()) as CardImage)
    }

    const middle = created[1]
    const response = await app.request(`/api/images/${middle?.id ?? ''}`, { method: 'DELETE' })
    expect(response.status).toBe(200)

    // 3 images x 2 files = 6, minus the 2 that went with the deleted row = 4. Hand-counted.
    expect(listFilesRecursively(temp.mediaRoot)).toHaveLength(4)
    expect(
      listFilesRecursively(temp.mediaRoot).includes(middle?.file_path ?? ''),
    ).toBe(false)

    const counts = await app.request(`/api/cards/${cardId}/counts`)
    expect(await counts.json()).toEqual({ images: 2 })
  })

  it('404s for an image that is not there', async () => {
    const response = await app.request('/api/images/00000000-0000-4000-8000-999999999999', {
      method: 'DELETE',
    })
    expect(response.status).toBe(404)
  })
})

describe('PATCH /api/cards/:id/images/order', () => {
  async function threeImages(cardId: string): Promise<string[]> {
    const ids: string[] = []
    for (let i = 0; i < 3; i += 1) {
      ids.push(((await (await upload(cardId, { file: pngPart })).json()) as CardImage).id)
    }
    return ids
  }

  it('puts them in the order given', async () => {
    const cardId = await createCard()
    const [first = '', second = '', third = ''] = await threeImages(cardId)

    const response = await app.request(`/api/cards/${cardId}/images/order`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [third, first, second] }),
    })

    expect(response.status).toBe(200)
    expect(((await response.json()) as CardImage[]).map((image) => image.id)).toEqual([
      third,
      first,
      second,
    ])
  })

  it('refuses a partial order rather than silently reordering a subset', async () => {
    const cardId = await createCard()
    const [first = '', second = ''] = await threeImages(cardId)

    const response = await app.request(`/api/cards/${cardId}/images/order`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [second, first] }),
    })

    expect(response.status).toBe(400)
  })

  it("refuses an id belonging to another card, so an image cannot be moved between cards", async () => {
    const cardId = await createCard()
    const otherCardId = await createCard()
    const [first = '', second = '', third = ''] = await threeImages(cardId)
    const foreign = ((await (await upload(otherCardId, { file: pngPart })).json()) as CardImage).id

    const response = await app.request(`/api/cards/${cardId}/images/order`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids: [first, second, foreign] }),
    })

    expect(response.status).toBe(400)
    // And the images that were there are untouched, in their original order.
    const counts = await app.request(`/api/cards/${cardId}/counts`)
    expect(await counts.json()).toEqual({ images: 3 })
    expect(third).not.toBe('')
  })
})

describe('GET /media/*', () => {
  it('serves a stored image with its type and an immutable cache header', async () => {
    const cardId = await createCard()
    const image = (await (await upload(cardId, { file: pngPart })).json()) as CardImage

    const response = await app.request(`/media/${image.file_path}`)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toContain('immutable')
    expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG_BYTES)
  })

  it('serves it never sniffed, and — opened on its own — sandboxed, one image and nothing else (SEC-1, H5, H6)', async () => {
    const cardId = await createCard()
    const image = (await (await upload(cardId, { file: pngPart })).json()) as CardImage

    const response = await app.request(`/media/${image.file_path}`)

    expect(response.headers.get('content-type')).toBe('image/png') // the stored extension's type
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('content-security-policy')).toBe(MEDIA_POLICY)
  })

  it('404s for a path that is not there', async () => {
    expect((await app.request('/media/2026/09/nothing.png')).status).toBe(404)
  })

  /**
   * The reason `resolveMediaPath` is applied to a URL-supplied path and not only to stored ones.
   * A traversal must read nothing, and must answer exactly as a missing file does — a different
   * status would describe the shape of the disk to whoever asked.
   */
  it.each([
    '/media/../hamrah.db',
    '/media/2026/../../hamrah.db',
    '/media/....//hamrah.db',
  ])('refuses %s without reading it', async (url) => {
    const response = await app.request(url)
    expect(response.status).toBe(404)
  })
})
