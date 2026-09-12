/**
 * Thumbnails, made in the browser (D-050).
 *
 * The image is already decoded the moment it arrives — from the clipboard, from a drop, or from
 * the picker, all three hand over the same `File`. Drawing it to a canvas and exporting a WebP
 * costs no dependency, and it hands back the source dimensions for free, which is exactly what
 * `card_images.width` / `.height` need in order to reserve layout space (ARCHITECTURE.md §5).
 *
 * The alternative was `sharp` on the server: robust and uniform, and a native binary to carry
 * across Node upgrades for as long as this app lives. "It does not trust the browser" is its real
 * advantage and it buys nothing here — D-001 is one user, one machine, no network. The browser is
 * the user.
 */

/** §5: "~400px WebP". The longest edge, so a wide chart and a tall one both land near it. */
const THUMBNAIL_EDGE = 400

/** Enough for a screenshot at strip size; past this the file grows faster than it looks better. */
const THUMBNAIL_QUALITY = 0.82

export interface Measured {
  /** The ~400px WebP, or null if this browser would not make one. */
  thumbnail: Blob | null
  /** The **source** dimensions, not the thumbnail's — the list reserves space for the original. */
  width: number
  height: number
}

/**
 * Measure an image and make its thumbnail.
 *
 * **Never rejects.** A card with a screenshot and no thumbnail is a working card that scrolls a
 * little heavier; a paste that failed because a canvas export did is a lost entry, and UX rule 4
 * says nothing is lost. So a browser that cannot decode the file, or cannot encode WebP, gets
 * zero dimensions and no thumbnail, and the upload goes ahead with the original alone — which the
 * server already accepts, since `thumb` is optional and `width`/`height` are nullable.
 */
export async function measureAndThumbnail(file: File): Promise<Measured> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    return { thumbnail: null, width: 0, height: 0 }
  }

  const { width, height } = bitmap
  try {
    return { thumbnail: await encodeThumbnail(bitmap), width, height }
  } catch {
    return { thumbnail: null, width, height }
  } finally {
    // Decoded bitmaps hold real memory outside the JS heap. He pastes all day; not closing them
    // is how a long session turns into a slow one.
    bitmap.close()
  }
}

async function encodeThumbnail(bitmap: ImageBitmap): Promise<Blob | null> {
  const scale = Math.min(1, THUMBNAIL_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d')
  if (context === null) return null
  context.drawImage(bitmap, 0, 0, width, height)

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/webp', THUMBNAIL_QUALITY)
  })

  // A browser that does not support WebP silently hands back a PNG instead, and a PNG "thumbnail"
  // of a chart can be larger than the original — which would make every list view slower, the
  // exact opposite of why thumbnails exist. Better none at all.
  return blob !== null && blob.type === 'image/webp' ? blob : null
}
