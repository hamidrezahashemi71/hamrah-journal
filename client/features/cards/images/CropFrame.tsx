import { useEffect, useId, useRef, useState, type PointerEvent } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import styles from './CropFrame.module.css'
import { IMAGES_WORDS } from './locale/index.ts'
import { cropRectOf, selectionOf, type Drag, type Point, type Rect, type Size } from './windowShot.ts'

interface CropFrameProps {
  /** The window's one frame, at its own pixels. */
  readonly frame: HTMLCanvasElement
  readonly onKeep: (rect: Rect) => void
  readonly onDrop: () => void
}

/** A drag, with the size the frame was shown at when it was made — the ratio `cropRectOf` maps it by. */
interface ShownDrag extends Drag {
  readonly shown: Size
}

/**
 * **«از پنجره»'s crop, in the image box — never a modal (P4)** (SHOT-1 part A, D-1083). The window's one frame, scaled
 * to the box; a drag draws the part to keep (dashed); **Enter keeps it** — no drag, or one under 8 px: the whole frame;
 * **Esc drops it**. One hint line, no buttons. Left to right whatever the page's direction: a picture is not mirrored
 * (law 5's exception for charts). Both keys are taken here, so the card's dialog stays open (it honours a taken Esc,
 * D-574); Ctrl+Enter is the form's — a save, without the frame, which is his only once kept. `data-crop-keep` says the
 * size Enter would keep, in the frame's pixels.
 */
export function CropFrame({ frame, onKeep, onDrop }: CropFrameProps) {
  const words = useWords(IMAGES_WORDS).drop
  const hint = useId()
  const group = useRef<HTMLDivElement>(null)
  const shown = useRef<HTMLCanvasElement>(null)
  const [drag, setDrag] = useState<ShownDrag | null>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    shown.current?.getContext('2d')?.drawImage(frame, 0, 0)
    group.current?.focus()
  }, [frame])

  const at = (event: PointerEvent<HTMLCanvasElement>): { point: Point; shown: Size } => {
    const box = event.currentTarget.getBoundingClientRect()
    return { point: { x: event.clientX - box.left, y: event.clientY - box.top }, shown: { width: box.width, height: box.height } }
  }
  const keeps = cropRectOf(drag, drag?.shown ?? frame, frame)
  const drawn = drag === null ? null : selectionOf(drag, drag.shown)

  return (
    <div
      ref={group}
      className={styles.crop}
      dir="ltr"
      role="group"
      tabIndex={0}
      aria-label={words.cropLabel}
      aria-describedby={hint}
      data-crop-keep={`${String(keeps.width)}x${String(keeps.height)}`}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onDrop()
        } else if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
          event.preventDefault()
          onKeep(keeps)
        }
      }}
    >
      <div className={styles.stage}>
        <canvas
          ref={shown}
          className={styles.frame}
          width={frame.width}
          height={frame.height}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.currentTarget.setPointerCapture(event.pointerId)
            const { point, shown: size } = at(event)
            setDragging(true)
            setDrag({ from: point, to: point, shown: size })
          }}
          onPointerMove={(event) => {
            if (!dragging) return
            const { point } = at(event)
            setDrag((before) => (before === null ? null : { ...before, to: point }))
          }}
          onPointerUp={() => { setDragging(false) }}
          onPointerCancel={() => { setDragging(false) }}
        />
        {drawn !== null && (
          <span
            className={styles.selection}
            style={{ insetInlineStart: drawn.x, insetBlockStart: drawn.y, inlineSize: drawn.width, blockSize: drawn.height }}
          />
        )}
      </div>
      <p id={hint} className={styles.hint}>{words.crop}</p>
    </div>
  )
}
