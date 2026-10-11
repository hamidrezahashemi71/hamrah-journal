import type { CardImage } from './card-image.ts'

/**
 * Every media path a set of image rows points at, `thumb_path` included, with nulls dropped.
 *
 * Takes the rows rather than a whole `Backup` because the restore needs this for two different
 * sets — the backup's images and the journal's current ones — in order to compute which files it
 * may sweep. Having one of those go through a different code path is precisely how the two lists
 * would come to disagree.
 *
 * And they must not disagree, in four places: what the backup writer copies out, what the restore
 * validator insists is present, what the restore copies in, and what the sweep may delete. A
 * version that copied `file_path` but not `thumb_path` would restore and render — from the
 * originals — and nobody would notice the thumbnails had gone until a month page started
 * decoding full-size screenshots.
 *
 * Beside `backup.ts` rather than in it since 5L-B2, when two more tables joined the file's shape and took it to its
 * length ceiling; `backup.ts` still exports it, so every caller reads it where it always did.
 */
export function mediaPathsOf(images: readonly CardImage[]): string[] {
  return images.flatMap((image) =>
    image.thumb_path === null ? [image.file_path] : [image.file_path, image.thumb_path],
  )
}
