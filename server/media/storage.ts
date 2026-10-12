import fs from 'node:fs'
import path from 'node:path'

/**
 * `server/media/` owns the disk: what a stored path is allowed to be, how bytes get written,
 * and how files go away with their rows.
 */

/**
 * The only image types this app stores, and the extension each one gets.
 *
 * This map is doing two jobs on purpose. It is the accept-list, so an upload of anything else is
 * refused — and it is the *only* source of the extension that reaches a path, so the filename can
 * never carry a byte the user chose. `original_name` is metadata and stops at the row.
 *
 * SVG is deliberately absent. It is an image by MIME type and a scriptable document in practice,
 * and nothing about a TradingView screenshot needs it.
 *
 * Note what this is NOT: a check that the bytes really are a PNG. Sniffing magic numbers defends
 * against a hostile upload, and D-001 — one user, one machine, no network — is the decision that
 * says there is no such uploader here. D-050 uses that same argument to decline `sharp`; drawing
 * the line one way to refuse a dependency and the other way to add a byte parser would be having
 * it both ways.
 */
const ALLOWED_IMAGE_TYPES: Readonly<Record<string, string>> = Object.freeze({
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
})

/**
 * A pasted screenshot is 200–800 KB. This is not a security boundary; it is what stops an
 * accidentally pasted 20 MB image from being written and making every later scroll worse.
 */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024

export function isAllowedImageType(mimeType: string): boolean {
  return Object.hasOwn(ALLOWED_IMAGE_TYPES, mimeType)
}

/** The extension for a stored image, or a refusal. Never derived from a filename. */
export function extensionFor(mimeType: string): string {
  const extension = ALLOWED_IMAGE_TYPES[mimeType]
  if (extension === undefined) {
    throw new Error(
      `unsupported image type "${mimeType}" — expected one of ${Object.keys(ALLOWED_IMAGE_TYPES).join(', ')}`,
    )
  }
  return extension
}

/** The year and month digits an instant carries, read off the string. */
const INSTANT_MONTH = /^(\d{4})-(\d{2})-\d{2}T/

/**
 * Where an image is filed: `YYYY/MM/<uuid><ext>`, relative to the media root
 * (ARCHITECTURE.md §5).
 *
 * The year and month are the **digits of the instant**, not what a conversion makes of them
 * (D-041). An image created at `2026-01-01T00:30:00+03:30` is 2025-12-31T21:00Z; pushing it
 * through `Date` in a process running in UTC would file it under `2025/12`, a directory that
 * disagrees with the `created_at` on its own row — and the folder layout exists precisely so a
 * human can find a month's screenshots by looking.
 *
 * The name is a generated id and the extension comes from the allow-list, so every character of
 * this path is one the server chose.
 */
export function mediaRelativePath(id: string, extension: string, createdAt: string): string {
  const match = INSTANT_MONTH.exec(createdAt)
  if (match === null) {
    throw new Error(`expected an ISO instant to file the image under — got "${createdAt}"`)
  }
  return `${match[1] ?? ''}/${match[2] ?? ''}/${id}${extension}`
}

/**
 * Resolve a stored relative path against the media root, refusing anything that escapes it.
 *
 * `MediaPathSchema` already constrains what may be *stored*; this is the second gate, applied
 * every time a path is about to touch the filesystem. Two gates rather than one because the
 * cost is a string comparison and the failure mode is deleting a file outside the media root.
 */
export function resolveMediaPath(mediaRoot: string, relativePath: string): string {
  const root = path.resolve(mediaRoot)
  const resolved = path.resolve(root, relativePath)

  if (!resolved.startsWith(root + path.sep)) {
    throw new Error(`media path escapes the media root: ${relativePath}`)
  }
  return resolved
}

/**
 * Write an image, atomically: a temp file first, then a rename into place.
 *
 * A rename within a filesystem is atomic, so a reader — or a crash — sees either no file or the
 * whole file, never a truncated one. That matters because the row is written *after* the file: a
 * half-written image behind a valid-looking row is a broken picture the user sees, and there is
 * nothing in the row to say it is broken.
 *
 * The temp file is created **in the destination directory**, not in the OS temp directory. A
 * rename across devices is not a rename at all — Node falls back to a copy, which is exactly the
 * non-atomic write this function exists to avoid, and `data/` may well sit on a different drive
 * from `%TEMP%` on this machine.
 *
 * `.tmp-<random>` rather than a fixed suffix so two writes cannot collide on the temp name.
 */
export function writeMediaFile(mediaRoot: string, relativePath: string, bytes: Uint8Array): void {
  const destination = resolveMediaPath(mediaRoot, relativePath)
  const directory = path.dirname(destination)
  fs.mkdirSync(directory, { recursive: true })

  const temporary = path.join(directory, `.tmp-${crypto.randomUUID()}`)
  try {
    fs.writeFileSync(temporary, bytes)
    fs.renameSync(temporary, destination)
  } catch (cause: unknown) {
    // A failed write must not leave its own debris behind for the sweeper to puzzle over.
    fs.rmSync(temporary, { force: true })
    throw cause
  }
}

/** A stored path whose file is not on disk — a copy's source that went missing (UX-4). */
export class MediaFileMissing extends Error {
  override readonly name = 'MediaFileMissing'
}

/**
 * **Copy one stored file to a new stored path** (UX-4, D-470) — a pasted card's images are files of their own, never a
 * second row pointing at the same one: an image's path is one row's (`backup/export.ts`), and the source card can be
 * destroyed fifteen seconds after it is deleted, which would take a shared file with it.
 *
 * Both ends go through `resolveMediaPath`. Atomic as `writeMediaFile` is, and for its reason: the bytes land under a
 * temp name in the destination directory and are renamed into place, so a row never points at half a copy. A path
 * that already holds a file is refused — the name is a fresh id, so that would be two rows on one file.
 */
export function copyMediaFile(mediaRoot: string, fromRelativePath: string, toRelativePath: string): void {
  const source = resolveMediaPath(mediaRoot, fromRelativePath)
  const destination = resolveMediaPath(mediaRoot, toRelativePath)
  if (!fs.existsSync(source)) throw new MediaFileMissing(`no stored file at ${fromRelativePath}`)
  if (fs.existsSync(destination)) throw new Error(`a stored file already exists at ${toRelativePath}`)

  const directory = path.dirname(destination)
  fs.mkdirSync(directory, { recursive: true })
  const temporary = path.join(directory, `.tmp-${crypto.randomUUID()}`)
  try {
    fs.copyFileSync(source, temporary)
    fs.renameSync(temporary, destination)
  } catch (cause: unknown) {
    fs.rmSync(temporary, { force: true })
    throw cause
  }
}

/**
 * Unlink files that have already had their rows removed.
 *
 * Deletion order is rows first, then files (ARCHITECTURE.md §5). A crash between the two
 * leaves an unreferenced file, which is harmless and sweepable; the reverse leaves a row
 * pointing at nothing, which the user sees as a broken image.
 *
 * `force` so a file already gone is not an error — that is the crash case above, and failing
 * here would block the rest of the cleanup for no benefit.
 */
export function deleteMediaFiles(mediaRoot: string, relativePaths: readonly (string | null)[]): void {
  for (const relativePath of relativePaths) {
    if (relativePath === null) continue
    fs.rmSync(resolveMediaPath(mediaRoot, relativePath), { force: true })
  }
}
