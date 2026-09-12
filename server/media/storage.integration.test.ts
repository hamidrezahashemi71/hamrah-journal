import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  MAX_UPLOAD_BYTES,
  extensionFor,
  isAllowedImageType,
  mediaRelativePath,
  resolveMediaPath,
  writeMediaFile,
} from './storage.ts'
import { MediaPathSchema } from '../../shared/schemas/card-image.ts'

/**
 * The write half of the media store. These are integration tests rather than unit tests because
 * the things worth proving here are the ones a mock filesystem would have to fake: that a rename
 * lands, that a temp file does not survive, that a directory is created.
 *
 * Expected values are written by hand — a path built by calling the function under test would
 * only prove it agrees with itself.
 */

let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-media-'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort()
}

describe('the allow-list is the only thing that decides an extension', () => {
  it.each([
    ['image/png', '.png'],
    ['image/jpeg', '.jpg'],
    ['image/webp', '.webp'],
    ['image/gif', '.gif'],
  ])('maps %s to %s', (mime, extension) => {
    expect(isAllowedImageType(mime)).toBe(true)
    expect(extensionFor(mime)).toBe(extension)
  })

  it.each([
    'image/svg+xml', // scriptable — an image by MIME, a document in practice
    'image/tiff',
    'application/pdf',
    'text/plain',
    'image/png; charset=utf-8',
    'IMAGE/PNG',
    '',
  ])('refuses %s', (mime) => {
    expect(isAllowedImageType(mime)).toBe(false)
    expect(() => extensionFor(mime)).toThrow(/image type/)
  })
})

describe('mediaRelativePath', () => {
  const id = '0c1a5f60-1111-4222-8333-444455556666'

  it('files an image under the year and month of its own instant', () => {
    expect(mediaRelativePath(id, '.png', '2026-09-10T00:15:00+03:30')).toBe(
      `2026/09/${id}.png`,
    )
  })

  /**
   * The digits of the string, never a conversion (D-041). `2026-01-01T00:30:00+03:30` is
   * 2025-12-31T21:00Z — pushing it through `Date` in a UTC process would file it under
   * `2025/12`, a month that does not match the row's own `created_at`.
   */
  it('reads the digits, so a January instant never lands in the previous December', () => {
    expect(mediaRelativePath(id, '.webp', '2026-01-01T00:30:00+03:30')).toBe(
      `2026/01/${id}.webp`,
    )
  })

  it('produces a path the row schema accepts', () => {
    const relative = mediaRelativePath(id, '.jpg', '2026-09-10T12:00:00+03:30')
    expect(MediaPathSchema.parse(relative)).toBe(relative)
  })

  it('refuses an instant it cannot read a year and month out of', () => {
    expect(() => mediaRelativePath(id, '.png', 'yesterday')).toThrow(/instant/)
  })
})

describe('writeMediaFile', () => {
  const bytes = Buffer.from('pretend this is a PNG')

  it('creates the YYYY/MM directory and lands the file', () => {
    writeMediaFile(root, '2026/09/abc.png', bytes)

    expect(fs.readFileSync(path.join(root, '2026', '09', 'abc.png'))).toEqual(bytes)
  })

  /**
   * The temp file must be gone AND must have lived in the destination directory: a rename
   * across devices degrades to a copy and stops being atomic, which is the whole point of
   * writing to a temp name first.
   */
  it('leaves no temp file behind', () => {
    writeMediaFile(root, '2026/09/abc.png', bytes)

    expect(listFiles(root)).toEqual(['2026/09/abc.png'])
  })

  it('replaces an existing file at the same path rather than failing', () => {
    writeMediaFile(root, '2026/09/abc.png', bytes)
    writeMediaFile(root, '2026/09/abc.png', Buffer.from('second write'))

    expect(fs.readFileSync(path.join(root, '2026', '09', 'abc.png'), 'utf8')).toBe('second write')
    expect(listFiles(root)).toEqual(['2026/09/abc.png'])
  })

  it('refuses a path that escapes the media root, and writes nothing', () => {
    expect(() => writeMediaFile(root, '../escaped.png', bytes)).toThrow(/escapes the media root/)
    expect(listFiles(root)).toEqual([])
    expect(fs.existsSync(path.join(path.dirname(root), 'escaped.png'))).toBe(false)
  })
})

describe('resolveMediaPath — the second gate, unchanged from day 2', () => {
  it.each(['../secrets.txt', '2026/../../secrets.txt', '/etc/passwd'])(
    'refuses %s',
    (relative) => {
      expect(() => resolveMediaPath(root, relative)).toThrow(/escapes the media root/)
    },
  )

  it('accepts a path that stays inside', () => {
    expect(resolveMediaPath(root, '2026/09/abc.png')).toBe(
      path.join(root, '2026', '09', 'abc.png'),
    )
  })
})

describe('the upload cap', () => {
  /**
   * A pasted TradingView screenshot is 200–800 KB. The cap is not a security boundary — it is
   * what stops an accidentally pasted 20 MB image from being written and quietly making every
   * later day-list scroll worse.
   */
  it('is 8 MB, comfortably above a screenshot and well below an accident', () => {
    expect(MAX_UPLOAD_BYTES).toBe(8 * 1024 * 1024)
    expect(MAX_UPLOAD_BYTES).toBeGreaterThan(800 * 1024)
    expect(MAX_UPLOAD_BYTES).toBeLessThan(20 * 1024 * 1024)
  })
})
