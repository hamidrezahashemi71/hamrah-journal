import path from 'node:path'

import type { CardImage } from '../../shared/schemas/card-image.ts'
import { copyMediaFile, deleteMediaFiles, mediaRelativePath } from '../media/storage.ts'

/** An image of the source, beside the row its copy will be. */
export interface ImageCopy {
  readonly original: CardImage
  readonly copy: CardImage
}

/**
 * **A card's images as another card will hold them** (UX-4, D-469; PLAN-DUP-1, D-1116): the same pictures, order and
 * measurements, under a new id and **a new file of its own** — two rows naming one file would let the destruction, or the
 * removal, of one card's picture take the other's, and one card's history name a file the other's delete removed.
 */
export function imageCopiesOf(originals: readonly CardImage[], cardId: string, at: string, newId: () => string): ImageCopy[] {
  return originals.map((original) => {
    const id = newId()
    const copy: CardImage = {
      ...original,
      id,
      card_id: cardId,
      // Each extension from the stored path it copies: a thumbnail's type is in no column, and the server cannot
      // make one (D-050).
      file_path: mediaRelativePath(id, path.extname(original.file_path), at),
      thumb_path: original.thumb_path === null ? null : mediaRelativePath(`${id}-t`, path.extname(original.thumb_path), at),
      created_at: at,
    }
    return { original, copy }
  })
}

/**
 * **Files first, then the rows** (ARCHITECTURE.md §5's way in, as an upload does it): a row must never point at a file that is
 * not there yet. Whatever throws — a missing source file, a refused row — every file this call wrote is unlinked before the
 * error leaves. `write` is the caller's one transaction and the last thing in here: nothing after its commit may unlink.
 */
export function withCopiedFiles<T>(mediaRoot: string, copies: readonly ImageCopy[], write: () => T): T {
  const written: string[] = []
  try {
    for (const { original, copy } of copies) {
      copyMediaFile(mediaRoot, original.file_path, copy.file_path)
      written.push(copy.file_path)
      if (original.thumb_path !== null && copy.thumb_path !== null) {
        copyMediaFile(mediaRoot, original.thumb_path, copy.thumb_path)
        written.push(copy.thumb_path)
      }
    }
    return write()
  } catch (cause: unknown) {
    deleteMediaFiles(mediaRoot, written)
    throw cause
  }
}
