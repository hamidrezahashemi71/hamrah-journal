import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import styles from './CardImages.module.css'

/**
 * A card's screenshots, as the day list shows them.
 *
 * Two things make a month of 200 screenshots still scroll:
 *
 * 1. **The thumbnail, never the original** (ARCHITECTURE.md §5). The ~400px WebP is a few KB
 *    against a full chart capture's several hundred; the original is only fetched when one is
 *    opened.
 * 2. **The box is reserved before the bytes arrive.** `width` and `height` are populated columns
 *    precisely so `aspect-ratio` can be set from them — without it every row shifts as its images
 *    decode, and a list you are scanning re-flows under the eye.
 *
 * `loading="lazy"` on top of both, so a day far down the page costs nothing until it is reached.
 */
interface CardImagesProps {
  images: readonly CardImage[]
}

export function CardImages({ images }: CardImagesProps) {
  return (
    <ul className={styles.grid}>
      {images.map((image, index) => (
        <li key={image.id} className={styles.item}>
          {/* The original opens in a new tab — the "viewer" §5 mentions, at the cost of no
              component. A lightbox is not in SPEC.md §2 and the browser's own image view has
              zoom and pan already. */}
          {/*
            The accessible name lives on the LINK, and the thumbnail is `alt=""`.

            It used to be `alt={image.original_name}` — the user's own filename, which is
            `Screenshot 2026-09-11 at 14.22.03.png` in practice: digit soup read out character by
            character, and (being user text) it also wanted a `dir` it could never carry, because
            an attribute has no direction of its own. Naming the link by what it *does* answers
            both: the position is what distinguishes one screenshot from another in a card, and
            relative to a link whose purpose is stated the image really is decorative.

            It also says the tab will open, which `target="_blank"` otherwise does silently.
          */}
          <a
            className={styles.link}
            href={`/media/${image.file_path}`}
            target="_blank"
            rel="noreferrer"
            aria-label={`Open screenshot ${String(index + 1)} of ${String(images.length)} in a new tab`}
          >
            <img
              className={styles.thumb}
              src={`/media/${image.thumb_path ?? image.file_path}`}
              alt=""
              loading="lazy"
              decoding="async"
              {...(image.width !== null && image.height !== null
                ? { width: image.width, height: image.height }
                : {})}
              style={
                image.width !== null && image.height !== null
                  ? ({
                      aspectRatio: `${String(image.width)} / ${String(image.height)}`,
                    })
                  : undefined
              }
            />
          </a>
        </li>
      ))}
    </ul>
  )
}
