import fs from 'node:fs'
import path from 'node:path'

import { z } from 'zod'

import { IdSchema } from '../../shared/schemas/primitives.ts'
import { CSP_HEADER, MEDIA_POLICY } from '../../shared/security/csp.ts'
import {
  MAX_UPLOAD_BYTES,
  extensionFor,
  isAllowedImageType,
  resolveMediaPath,
} from '../media/storage.ts'

/**
 * The request/response edge of image handling: turning a multipart part into bytes the media
 * store will accept, and turning a stored path back into a file the browser can render.
 *
 * It lives beside `app.ts` rather than inside it to keep that file readable (CLAUDE.md rule 11),
 * and it holds no rules of its own — the allow-list and the cap are the media store's, and this
 * only applies them and phrases the refusal.
 */

/**
 * One entry of a multipart body.
 *
 * Derived from `FormData` itself rather than written out, because the server's tsconfig has no
 * DOM lib (D-028) and `FormDataEntryValue` is a DOM name. Reading it off the real declaration
 * also means it cannot drift from what `formData().get()` actually hands back.
 */
export type FormEntry = ReturnType<FormData['get']>

/** What a validated upload part carries: bytes the server measured, and a name it chose. */
export interface Upload {
  bytes: Uint8Array
  mimeType: string
  extension: string
}

/**
 * Read one file field out of a multipart body, or refuse it with a sentence a person can act on.
 *
 * Three things are checked, in the order that keeps the cost down: that the field is a file at
 * all, that its type is one we store, and that it is within the cap. The size comes from
 * `File.size` **before** the bytes are materialised, so a 20 MB paste is refused without ever
 * being held in memory.
 *
 * `byte_size` is then measured from the bytes rather than taken from `File.size`, because the row
 * should record what was actually written.
 */
export async function readUpload(value: FormEntry, field: string): Promise<Upload> {
  if (value === null || typeof value === 'string') {
    throw new RequestRefused(`${field}: expected an image file`)
  }

  const mimeType = value.type
  if (!isAllowedImageType(mimeType)) {
    throw new RequestRefused(
      `${field}: ${mimeType === '' ? 'a file with no type' : `"${mimeType}"`} is not an image this journal stores — use PNG, JPEG, WebP or GIF`,
    )
  }

  if (value.size > MAX_UPLOAD_BYTES) {
    throw new RequestRefused(
      `${field}: that image is ${megabytes(value.size)} MB and the limit is ${megabytes(MAX_UPLOAD_BYTES)} MB`,
    )
  }

  const buffer: ArrayBuffer = await value.arrayBuffer()
  return { bytes: new Uint8Array(buffer), mimeType, extension: extensionFor(mimeType) }
}

function megabytes(bytes: number): string {
  // Display only, and not money — a tenth of a megabyte is the right precision for a message
  // whose job is "that was far too big", and the value never re-enters the system.
  return (Math.round((bytes / (1024 * 1024)) * 10) / 10).toFixed(1)
}

/**
 * A refusal the person can read, mapped to 400 by `app.onError` alongside `ZodError` and the
 * SQLite constraint codes (D-025) — all of them a layer doing its job, not a fault.
 *
 * Used for the two things that are decided here rather than by a schema: an upload we will not
 * store, and an image order that is not this card's images. The second one looks like a client
 * bug and mostly is, but it is also what a **stale list** produces — two windows open, one
 * deletes an image while the other reorders — and answering a person's button press with a 500
 * for that is the exact failure D-025 was written about.
 */
export class RequestRefused extends Error {
  override readonly name = 'RequestRefused'
}

/** The order a card's images should sit in: its own ids, all of them, once each. */
export const ImageOrderSchema = z.strictObject({
  ids: z.array(IdSchema).min(1),
})

/** Extension → what to tell the browser it is. The inverse of the media store's allow-list. */
const CONTENT_TYPES: Readonly<Record<string, string>> = Object.freeze({
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
})

/**
 * Serve one stored image.
 *
 * The path arrives from the URL, so it goes through `resolveMediaPath` before anything touches
 * the disk — the same gate every other caller uses, and the reason a `..` in the request cannot
 * read a file outside `data/media/`.
 *
 * Filenames are generated UUIDs and a stored image is never rewritten in place, so the content at
 * a given URL is immutable and can be cached hard. That is what keeps a month of screenshots
 * scrolling on a second visit.
 */
export function serveMediaFile(mediaRoot: string, relativePath: string): Response {
  let absolute: string
  try {
    absolute = resolveMediaPath(mediaRoot, relativePath)
  } catch {
    // Deliberately the same answer as a missing file. A path that escapes the root is a request
    // for something that is not ours to talk about, and distinguishing it would only describe
    // the layout of the disk to whoever asked.
    return new Response('not found', { status: 404 })
  }

  const contentType = CONTENT_TYPES[path.extname(absolute).toLowerCase()]
  if (contentType === undefined || !fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    return new Response('not found', { status: 404 })
  }

  return new Response(fs.readFileSync(absolute), {
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
      // Opened on its own, a sandboxed image and nothing else (SEC-1, D-1060); never sniffed — the request rule's stamp (H6).
      [CSP_HEADER]: MEDIA_POLICY,
    },
  })
}
