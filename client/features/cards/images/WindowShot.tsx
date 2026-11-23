import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { useWords } from '../../../app/locale/useWords.ts'
import { Button, Tooltip } from '../../../design/index.ts'
import type { ImageNotice } from './clipboard.ts'
import { grabFrame, pngOf } from './frame.ts'
import { IMAGES_WORDS } from './locale/index.ts'
import { captureHostOf, pressAsks, takeOneFrame, WINDOW_CAPTURE, type CaptureHost, type Rect, type ShotState } from './windowShot.ts'

/** What the image box needs of «از پنجره»: whether it can be drawn, the frame on show, and the press, keep and drop. */
export interface WindowShot {
  readonly host: CaptureHost | null
  readonly frame: HTMLCanvasElement | null
  readonly press: () => void
  readonly keep: (rect: Rect) => void
  readonly drop: () => void
  readonly anchor: RefObject<HTMLButtonElement | null>
}

const OFF: ShotState<HTMLCanvasElement> = { phase: 'off' }

/**
 * **«از پنجره», wired to the page** (SHOT-1 part A, D-1083; the rules are `windowShot.ts`'s). A press first disarms
 * «منتظر عکس» (`beforePress`) — the chooser takes the focus, and its return would read the clipboard — then asks the
 * browser for a window and takes one frame (`takeOneFrame`: the capture stopped whatever happens). The frame is shown in
 * the crop; **kept**, its part goes to `onFiles` — the form's `addFiles`, the paste's own path, staging, 8-MB rule and
 * refusals; **dropped**, it is gone. Either way the focus goes back to the press. A refusal is the box's one notice
 * (`noWindow`, `captureFailed`). Leaving the card mid-capture drops whatever comes back.
 */
export function useWindowShot(onFiles: (files: File[]) => void, onReject: (notice: ImageNotice) => void, beforePress: () => void): WindowShot {
  // Read once: whether this page can capture a window does not change while the form is open.
  const [host] = useState(() => captureHostOf(window))
  const [state, setState] = useState<ShotState<HTMLCanvasElement>>(OFF)
  const current = useRef(state)
  const anchor = useRef<HTMLButtonElement>(null)
  const live = useRef(true)
  const handlers = useRef({ onFiles, onReject, beforePress })
  useEffect(() => { handlers.current = { onFiles, onReject, beforePress } })
  useEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  const set = useCallback((next: ShotState<HTMLCanvasElement>): void => {
    current.current = next
    setState(next)
  }, [])

  const press = useCallback((): void => {
    if (host === null || !pressAsks(current.current)) return
    handlers.current.beforePress()
    set({ phase: 'asking' })
    void takeOneFrame(() => host.getDisplayMedia(WINDOW_CAPTURE), grabFrame).then((shot) => {
      if (!live.current) return
      if (shot.state === 'frame') {
        set({ phase: 'cropping', frame: shot.frame })
        return
      }
      set(OFF)
      handlers.current.onReject(shot.state)
    })
  }, [host, set])

  const drop = useCallback((): void => {
    set(OFF)
    anchor.current?.focus()
  }, [set])

  const keep = useCallback((rect: Rect): void => {
    const now = current.current
    if (now.phase !== 'cropping') return
    drop()
    void pngOf(now.frame, rect).then(
      (file) => { if (live.current) handlers.current.onFiles([file]) },
      () => { if (live.current) handlers.current.onReject('captureFailed') },
    )
  }, [drop])

  return { host, frame: state.phase === 'cropping' ? state.frame : null, press, keep, drop, anchor }
}

/**
 * **The press** (SHOT-1 part A, D-1083): a `secondary` `sm` beside «منتظر عکس», the pack's `mousePointerClick`, the
 * limits in its tooltip — the browser asks which window on every press (no page can keep that choice), and a minimised
 * window gives no picture. Not drawn where the page cannot capture a window.
 */
export function WindowShotButton({ shot }: { shot: WindowShot }) {
  const words = useWords(IMAGES_WORDS).drop
  if (shot.host === null) return null
  return (
    <Tooltip text={words.windowTip}>
      <Button ref={shot.anchor} variant="secondary" size="sm" icon="mousePointerClick" data-window-shot onClick={shot.press}>
        {words.window}
      </Button>
    </Tooltip>
  )
}
