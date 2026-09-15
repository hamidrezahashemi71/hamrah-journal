import { useDirection } from '@radix-ui/react-direction'

import type { CardImage } from '../../../../shared/schemas/card-image.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { Button, Dialog } from '../../../design/index.ts'
import { COMMON_WORDS } from '../../../design/locale/index.ts'
import { IMAGES_WORDS } from './locale/index.ts'
import styles from './Lightbox.module.css'

/**
 * **A screenshot, full size, in a dialog.** `PHASE2_CARD_INTERACTION_SPEC.md` §4.
 *
 * On the native `<dialog>` through `Dialog` (D-033): the focus trap, `Esc` and the backdrop come with
 * it, and focus goes back to the thumbnail that opened it because `Dialog` restores its opener on
 * unmount (D-068). No library — nothing here needs one.
 *
 * | | |
 * |---|---|
 * | source | **`file_path`, never `thumb_path`** — see below |
 * | size | natural, capped to the window, never upscaled (`Lightbox.module.css`) |
 * | arrow keys | the screenshots **of this card**, in card order; stops at either end. The key toward the end edge is "next": `→` left to right, `←` right to left (13a) |
 * | caption | the file's original name, as the heading; its position when it has none |
 *
 * **The thumbnail trap, because it is silent.** The list renders the ~400px WebP. A viewer that reused
 * the thumbnail's `src` would look like it works and show 400px scaled up — blurriest on exactly the
 * chart detail he opened it to read. The source is built from `file_path` here, and the e2e spec asserts
 * it against the stored row.
 *
 * Out, per §5: zoom, pan, rotate, a download button, and moving between different cards' screenshots.
 */
interface LightboxProps {
  images: readonly CardImage[]
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
}

export function Lightbox({ images, index, onIndexChange, onClose }: LightboxProps) {
  const words = useWords(IMAGES_WORDS).viewer
  const common = useWords(COMMON_WORDS)
  // The same one value as `<html dir>` (D-145): in a right-to-left page the card's screenshots run from the
  // right, so the next one is to the left, and `←` goes to it (PHASE3 spec §6).
  const nextKey = useDirection() === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
  const previousKey = nextKey === 'ArrowLeft' ? 'ArrowRight' : 'ArrowLeft'
  const image = images[index]
  if (image === undefined) return null

  const count = images.length
  const position = words.title(index + 1, count)
  const name = image.original_name === null || image.original_name.trim() === '' ? null : image.original_name
  const atStart = index === 0
  const atEnd = index === count - 1

  function step(delta: -1 | 1): void {
    const next = index + delta
    if (next >= 0 && next < count) onIndexChange(next)
  }

  return (
    <Dialog
      open
      size="viewer"
      // A filename is his own text, so it gets its own `dir` (D-066).
      title={name === null ? position : <span dir="auto">{name}</span>}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key === nextKey) {
          event.preventDefault()
          step(1)
        } else if (event.key === previousKey) {
          event.preventDefault()
          step(-1)
        }
      }}
      footer={
        <>
          {count > 1 && (
            <>
              <span className={styles.position}>{position}</span>
              {/*
                `aria-disabled` rather than `disabled` at the ends: a disabled button drops focus, and in
                a modal that leaves the arrow keys with nowhere to land (day-10 punch list, M5).
              */}
              <Button variant="ghost" size="sm" aria-disabled={atStart} onClick={() => { step(-1) }}>
                {words.previous}
              </Button>
              <Button variant="ghost" size="sm" aria-disabled={atEnd} onClick={() => { step(1) }}>
                {words.next}
              </Button>
            </>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            {common.close}
          </Button>
        </>
      }
    >
      <img className={styles.image} src={`/media/${image.file_path}`} alt={position} decoding="async" />
    </Dialog>
  )
}
