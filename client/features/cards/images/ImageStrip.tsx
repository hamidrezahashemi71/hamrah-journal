import { use, useRef } from 'react'
import { flushSync } from 'react-dom'

import { useWords } from '../../../app/locale/useWords.ts'
import { Arrow } from '../../../design/index.ts'
import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import { mentionsAPicture } from '../../text-marks/index.ts'
import { ImageZoneContext } from './ImageDropZone.tsx'
import { IMAGES_WORDS } from './locale/index.ts'
import { renumbered, type KeptImage, type PendingImage, type StagedImage } from './staged.ts'
import { useShotDrag } from './useShotDrag.ts'
import styles from './ImageStrip.module.css'

/**
 * The images on a card being written, with their controls.
 *
 * Reorder is the ← → buttons — the keyboard's and the touch's way (`scope-warden`, day 8: UX rule 2) —
 * and, since UX-12 item 6 (D-1114), a drag of the thumbnail onto another's place (`useShotDrag`).
 *
 * **Each thumbnail wears its number** (UX-12 item 5, D-1113), so he knows what «عکس 2» in the text will name; and while a
 * reorder has given such a reference another meaning, one quiet line under the strip says so.
 */
interface ImageStripProps {
  staged: readonly StagedImage[]
  /** The pictures as they are stored, and the form's own texts — what tells a reorder from a renumbered reference. */
  saved: readonly CardImage[]
  texts: Readonly<Record<string, string>>
  onRemove: (index: number) => void
  onMove: (index: number, delta: number) => void
}

type Control = 'earlier' | 'later' | 'remove'

/** What to show for an entry that has an image, and the box to reserve for it. */
function previewOf(entry: KeptImage | PendingImage): { src: string; width: number; height: number } {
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

export function ImageStrip({ staged, saved, texts, onRemove, onMove }: ImageStripProps) {
  const words = useWords(IMAGES_WORDS).strip
  const list = useRef<HTMLUListElement>(null)
  const zone = use(ImageZoneContext)
  const drag = useShotDrag(staged.length, onMove)

  const controlOf = (key: string, control: Control): HTMLButtonElement | null =>
    list.current?.querySelector<HTMLButtonElement>(`[data-key="${CSS.escape(key)}"] [data-control="${control}"]`) ??
    null

  /**
   * **Focus stays on the control that was pressed, wherever its image went** — punch-list B3 (12a).
   *
   * The end buttons used to be `disabled`, and a button that becomes disabled under the focus drops it to
   * `<body>`. So the press that finished a reorder — the last `→`, the one every reorder ends on — threw
   * the keyboard out of the dialog. They are `aria-disabled` now, with this no-op at the ends (D-130's
   * pattern in the viewer), and the moved image's same control is focused after the list has re-rendered.
   *
   * `flushSync` so the move has committed before focus is placed, rather than a pending-focus ref an
   * effect acts on later — a move refused while a save holds the strip changes nothing, and a ref left
   * waiting would fire on some unrelated render afterwards (D-128 uses it for the same reason).
   */
  function move(index: number, delta: number, control: Control): void {
    const entry = staged[index]
    const target = index + delta
    if (entry === undefined || target < 0 || target >= staged.length) return

    flushSync(() => { onMove(index, delta) })
    controlOf(entry.key, control)?.focus()
  }

  /**
   * After a removal, focus goes to the image that took its place, else the one before it, else — nothing
   * left — to **Add image**. A screenshot still being measured has no controls, so it is passed over.
   */
  function remove(index: number): void {
    const entry = staged[index]
    if (entry === undefined) return
    const neighbour = [...staged.slice(index + 1), ...staged.slice(0, index).reverse()].find(
      (candidate) => candidate.state !== 'measuring',
    )

    flushSync(() => { onRemove(index) })
    // Still there: a save holds the strip and refused it (D-142), so focus stays where it is.
    if (list.current?.querySelector(`[data-key="${CSS.escape(entry.key)}"]`)) return

    if (neighbour === undefined) zone?.focusPicker()
    else controlOf(neighbour.key, 'remove')?.focus()
  }

  if (staged.length === 0) return null

  return (
    <>
      <ul className={styles.strip} ref={list}>
        {staged.map((entry, index) => {
          // Pasting a large screenshot takes a moment to decode and encode. Its place is already taken
          // (D-137), so it says so there, in the position it will fill, rather than at the end.
          if (entry.state === 'measuring') {
            return (
              <li key={entry.key} data-key={entry.key} className={`${styles.item} ${styles.placeholder}`} aria-live="polite">
                {words.adding}
              </li>
            )
          }

          const { src, width, height } = previewOf(entry)
          const [place, count] = [index + 1, staged.length]
          const first = index === 0
          const last = index === staged.length - 1

          return (
            <li key={entry.key} data-key={entry.key} className={styles.item} {...drag(index)}>
              <img
                className={styles.preview}
                src={src}
                alt={words.alt(place, count)}
                // The thumbnail is what is dragged, never its picture: the browser would carry the image's own URL.
                draggable={false}
                // The reserved box. Known before the bytes arrive, which is why the columns are
                // populated at all — without it the dialog jumps as each preview decodes.
                style={
                  width > 0 && height > 0
                    ? ({ aspectRatio: `${String(width)} / ${String(height)}` })
                    : undefined
                }
              />

              <span className={styles.number} aria-hidden="true" data-shot-number>{words.number(place)}</span>
              <div className={styles.controls}>
                <button
                  type="button"
                  className={styles.control}
                  data-control="earlier"
                  aria-disabled={first}
                  aria-label={words.earlier(place, count)}
                  onClick={() => { move(index, -1, 'earlier') }}
                >
                  {/* Earlier is toward the strip's start edge, which is the right in a right-to-left form (13a). */}
                  <Arrow towards="start" />
                </button>
                <button
                  type="button"
                  className={styles.control}
                  data-control="later"
                  aria-disabled={last}
                  aria-label={words.later(place, count)}
                  onClick={() => { move(index, 1, 'later') }}
                >
                  <Arrow towards="end" />
                </button>
                <button
                  type="button"
                  className={`${styles.control} ${styles.remove}`}
                  data-control="remove"
                  aria-label={words.remove(place, count)}
                  onClick={() => { remove(index) }}
                >
                  ✕
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {renumbered(staged, saved) && mentionsAPicture(Object.values(texts), staged.length) && (
        <p className={styles.renumbered} role="status" data-renumbered>{words.renumbered}</p>
      )}
    </>
  )
}
