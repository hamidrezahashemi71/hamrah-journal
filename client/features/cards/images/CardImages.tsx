import { useState } from 'react'

import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Lightbox } from './Lightbox.tsx'
import { IMAGES_WORDS } from './locale/index.ts'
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
 *
 * ## Opening one (11d)
 *
 * A click opens the screenshot **in a dialog, full size** (`Lightbox`), where it used to open a new
 * browser tab. The journal is screenshots; one he cannot enlarge without leaving the app is one he will
 * not look at. The thumbnail is a `<button>` — which is also what keeps the click from opening the card
 * it sits in (`clickOpensCard`).
 */
interface CardImagesProps {
  images: readonly CardImage[]
}

export function CardImages({ images }: CardImagesProps) {
  /** Which screenshot is open, by position in this card. Null when the viewer is closed. */
  const [opened, setOpened] = useState<number | null>(null)
  const words = useWords(IMAGES_WORDS).card

  return (
    <>
      <ul className={styles.grid}>
        {images.map((image, index) => (
          <li key={image.id} className={styles.item}>
            {/*
              The accessible name lives on the BUTTON, and the thumbnail is `alt=""` — the user's own
              filename is `Screenshot 2026-09-11 at 14.22.03.png` in practice, digit soup read out
              character by character. The position is what tells one screenshot from another here.
            */}
            <button
              type="button"
              className={styles.link}
              aria-label={words.open(index + 1, images.length)}
              onClick={() => { setOpened(index) }}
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
            </button>
          </li>
        ))}
      </ul>

      {opened !== null && (
        <Lightbox
          images={images}
          index={opened}
          onIndexChange={setOpened}
          onClose={() => { setOpened(null) }}
        />
      )}
    </>
  )
}
