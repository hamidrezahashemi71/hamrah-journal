import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import type { Marks } from '../../../shared/text-marks/marks.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { swipeStepOf } from '../journal/useDaySwipe.ts'
import { LiveEventLines } from '../live-cards/LiveEventLines.tsx'
import { BlockText } from '../text-blocks/BlockText.tsx'
import { PictureLinksContext } from '../text-marks/index.ts'
import { READ_WORDS } from './locale/index.ts'
import { pictureStep } from './pictures.ts'
import { ReadShot } from './ReadShot.tsx'
import styles from './ReadScreen.module.css'

/** How long the picture a link went to stays marked (UX-12 item 5) — long enough to be found, never a state. */
const MARKED_MS = 1600

/**
 * **One card's page on the read screen** (READ-1) — mounted afresh for each card the walk reaches, so each starts at its
 * top. His text at reading size with his marks; a #live's event lines; his screenshots in their three sizes (`ReadShot`),
 * and one opened by its icon fills the page **inside the same dialog** (P4: never a modal over a modal) until a press or
 * Esc gives the page back as it was, the focus on that icon.
 *
 * **While a screenshot fills the page, ←/→ walk this card's pictures** (UX-12 item 4, D-1112), stopping at either end: the
 * keys are taken here, or they would reach the dialog and walk the DAY, dropping the picture he was reading.
 *
 * **«عکس N» in the text goes to picture N** (item 5, D-1113): its top at the page's top, outlined for a moment. The keyboard
 * stays on the link he pressed.
 *
 * A swipe walks the day by the day swipe's own rule (`swipeStepOf`) — but never one that ends a text selection, and
 * never while a screenshot fills the page.
 */
interface ReadPageProps {
  card: Card
  prose: string
  marks: Marks
  images: readonly CardImage[]
  event: LiveEvent | undefined
  instruments: readonly Instrument[]
  text: RefObject<HTMLElement | null>
  direction: 'ltr' | 'rtl'
  onStep: (step: 1 | -1) => void
}

export function ReadPage({ card, prose, marks, images, event, instruments, text, direction, onStep }: ReadPageProps) {
  const words = useWords(READ_WORDS)
  /** The picture filling the page. */
  const [frame, setFrame] = useState<number | null>(null)
  const touch = useRef<{ readonly x: number; readonly y: number } | null>(null)
  /** The icon that opened it — where the keyboard goes back to, whichever picture the arrows reached. */
  const openedAt = useRef<number | null>(null)
  const shot = frame === null ? undefined : images[frame]
  /** The picture a link just went to, from zero — a new one each press, so a second press marks it anew. */
  const [marked, setMarked] = useState<{ readonly at: number } | null>(null)
  useEffect(() => {
    if (marked === null) return undefined
    const timer = setTimeout(() => { setMarked(null) }, MARKED_MS)
    return () => { clearTimeout(timer) }
  }, [marked])
  const links = useMemo(() => ({
    count: images.length,
    go: (n: number): void => {
      document.querySelector(`[data-read-shot="${String(n - 1)}"]`)?.scrollIntoView({ block: 'start' })
      setMarked({ at: n - 1 })
    },
  }), [images.length])

  useEffect(() => {
    if (frame !== null || openedAt.current === null) return
    document.querySelector<HTMLElement>(`[data-read-full="${String(openedAt.current)}"]`)?.focus()
    openedAt.current = null
  }, [frame])

  const open = (at: number): void => {
    openedAt.current = at
    setFrame(at)
  }

  return (
    <>
      <div
        className={styles.page}
        hidden={shot !== undefined}
        data-read-page={card.id}
        onTouchStart={(start) => {
          const finger = start.touches[0]
          touch.current = start.touches.length === 1 && finger !== undefined ? { x: finger.clientX, y: finger.clientY } : null
        }}
        onTouchEnd={(end) => {
          const from = touch.current
          const finger = end.changedTouches[0]
          touch.current = null
          if (from === null || finger === undefined || window.getSelection()?.isCollapsed === false) return
          const step = swipeStepOf(finger.clientX - from.x, finger.clientY - from.y, direction)
          if (step !== null) onStep(step)
        }}
      >
        {prose !== '' && (
          // A #note's paragraphs drawn as he set them in the editor (NOTE-1A); any other text, the one <p> it always was.
          <PictureLinksContext value={links}>
            <BlockText text={prose} marks={marks} blocks={prose === card.body ? card.body_blocks : null} className={styles.text ?? ''} box={text} where="read" />
          </PictureLinksContext>
        )}
        {event !== undefined && <LiveEventLines card={card} event={event} instruments={instruments} media="none" />}
        {images.length > 0 && (
          <ul className={styles.images}>
            {images.map((image, index) => (
              <ReadShot key={image.id} at={index} src={`/media/${image.file_path}`} marked={marked?.at === index} onFull={open} />
            ))}
          </ul>
        )}
      </div>
      {shot !== undefined && frame !== null && (
        <button
          type="button"
          className={styles.frame}
          autoFocus
          aria-label={words.back}
          title={words.back}
          data-read-frame
          onClick={() => { setFrame(null) }}
          onKeyDown={(key) => {
            if (key.altKey || key.ctrlKey || key.metaKey || key.shiftKey) return
            const step = pictureStep(frame, images.length, key.key, direction)
            if (step === null && key.key !== 'Escape') return
            // Taken here, so the dialog does not close: Esc steps back to the page first (`Dialog` reads `defaultPrevented`).
            key.preventDefault()
            if (step !== null) key.stopPropagation() // an arrow is the pictures' here, never the day's
            setFrame(step)
          }}
        >
          <img src={`/media/${shot.file_path}`} alt={words.image(frame + 1)} decoding="async" />
        </button>
      )}
    </>
  )
}
