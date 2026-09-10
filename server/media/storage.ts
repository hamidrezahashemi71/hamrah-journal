import fs from 'node:fs'
import path from 'node:path'

/**
 * `server/media/` owns the disk. Today it owns only the deletion half — day 8 adds upload,
 * atomic writes and thumbnails.
 */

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
