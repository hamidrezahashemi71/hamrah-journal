import { useEffect, useRef, useState, type RefObject } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import type { CardImage } from '../../../shared/schemas/card-image.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { LiveEvent } from '../../../shared/schemas/live-event.ts'
import type { Marks } from '../../../shared/text-marks/marks.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { swipeStepOf } from '../journal/useDaySwipe.ts'
import { LiveEventLines } from '../live-cards/LiveEventLines.tsx'
import { BlockText } from '../text-blocks/BlockText.tsx'
import { READ_WORDS } from './locale/index.ts'
import styles from './ReadScreen.module.css'

/**
 * **One card's page on the read screen** (READ-1) — mounted afresh for each card the walk reaches, so each starts at its
 * top. His text at reading size with his marks; a #live's event lines; his screenshots large, and one pressed fills the
 * page **inside the same dialog** (P4: never a modal over a modal) until a press or Esc gives the page back as it was.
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
  const [frame, setFrame] = useState<number | null>(null)
  const touch = useRef<{ readonly x: number; readonly y: number } | null>(null)
  const returnTo = useRef<number | null>(null)
  const shot = frame === null ? undefined : images[frame]

  // The keyboard goes back to the screenshot it opened.
  useEffect(() => {
    if (frame !== null || returnTo.current === null) return
    document.querySelector<HTMLElement>(`[data-read-image="${String(returnTo.current)}"]`)?.focus()
    returnTo.current = null
  }, [frame])

  const close = (): void => {
    returnTo.current = frame
    setFrame(null)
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
          <BlockText text={prose} marks={marks} blocks={prose === card.body ? card.body_blocks : null} className={styles.text ?? ''} box={text} where="read" />
        )}
        {event !== undefined && <LiveEventLines card={card} event={event} instruments={instruments} media="none" />}
        {images.length > 0 && (
          <ul className={styles.images}>
            {images.map((image, index) => (
              <li key={image.id}>
                <button type="button" className={styles.shot} aria-label={words.image(index + 1)} data-read-image={index} onClick={() => { setFrame(index) }}>
                  <img src={`/media/${image.file_path}`} alt="" decoding="async" loading="lazy" />
                </button>
              </li>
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
          onClick={close}
          onKeyDown={(key) => {
            if (key.key !== 'Escape') return
            // Taken here, so the dialog does not close: Esc steps back to the page first (`Dialog` reads `defaultPrevented`).
            key.preventDefault()
            close()
          }}
        >
          <img src={`/media/${shot.file_path}`} alt={words.image(frame + 1)} decoding="async" />
        </button>
      )}
    </>
  )
}
