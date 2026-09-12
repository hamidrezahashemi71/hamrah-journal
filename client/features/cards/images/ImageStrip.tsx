import type { StagedImage } from './staged.ts'
import styles from './ImageStrip.module.css'

/**
 * The images on a card being written, with their controls.
 *
 * Reorder is ← → buttons rather than drag-and-drop (`scope-warden`, day 8): for the two to four
 * images a card carries they are equivalent to the user, and they are keyboard-operable with no
 * extra work — UX rule 2 is keyboard-first, and drag-and-drop fights it.
 */
interface ImageStripProps {
  staged: readonly StagedImage[]
  adding: boolean
  onRemove: (index: number) => void
  onMove: (index: number, delta: number) => void
}

/** What to show for an entry, and the box to reserve for it. */
function previewOf(entry: StagedImage): { src: string; width: number; height: number } {
  if (entry.state === 'pending') {
    return { src: entry.previewUrl, width: entry.width, height: entry.height }
  }
  // The stored thumbnail where there is one, the original otherwise — a row written before the
  // thumbnail pass existed, or one whose browser could not encode WebP, still renders.
  return {
    src: `/media/${entry.image.thumb_path ?? entry.image.file_path}`,
    width: entry.image.width ?? 0,
    height: entry.image.height ?? 0,
  }
}

export function ImageStrip({ staged, adding, onRemove, onMove }: ImageStripProps) {
  if (staged.length === 0 && !adding) return null

  return (
    <ul className={styles.strip}>
      {staged.map((entry, index) => {
        const { src, width, height } = previewOf(entry)
        const position = `${String(index + 1)} of ${String(staged.length)}`

        return (
          <li key={entry.key} className={styles.item}>
            <img
              className={styles.preview}
              src={src}
              alt={`Screenshot ${position}`}
              // The reserved box. Known before the bytes arrive, which is why the columns are
              // populated at all — without it the dialog jumps as each preview decodes.
              style={
                width > 0 && height > 0
                  ? ({ aspectRatio: `${String(width)} / ${String(height)}` })
                  : undefined
              }
            />

            <div className={styles.controls}>
              <button
                type="button"
                className={styles.control}
                disabled={index === 0}
                aria-label={`Move screenshot ${position} earlier`}
                onClick={() => { onMove(index, -1) }}
              >
                ←
              </button>
              <button
                type="button"
                className={styles.control}
                disabled={index === staged.length - 1}
                aria-label={`Move screenshot ${position} later`}
                onClick={() => { onMove(index, 1) }}
              >
                →
              </button>
              <button
                type="button"
                className={`${styles.control} ${styles.remove}`}
                aria-label={`Remove screenshot ${position}`}
                onClick={() => { onRemove(index) }}
              >
                ✕
              </button>
            </div>
          </li>
        )
      })}

      {/* Pasting a large screenshot takes a moment to decode and encode. Saying so beats a strip
          that appears not to have noticed the paste at all. */}
      {adding && (
        <li className={`${styles.item} ${styles.placeholder}`} aria-live="polite">
          Adding…
        </li>
      )}
    </ul>
  )
}
