import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

import { readClipboardImages, type ImageNotice } from './clipboard.ts'
import { escDisarms, imageSignature, onReturnRead, readsOnReturn, WAIT_OFF, type WaitState } from './waitForImage.ts'

/** What the image box needs of «منتظر عکس»: whether it is armed, its press, the press's element (for whose Esc it is), and its off. */
export interface WaitForImage {
  readonly armed: boolean
  readonly toggle: () => void
  readonly anchor: RefObject<HTMLButtonElement | null>
  /** Off, whatever it was doing — a press on «از پنجره» (SHOT-1 part A, D-1083), as his own Ctrl+V. */
  readonly disarm: () => void
}

/**
 * **«منتظر عکس», wired to the page** (SHOT-1 part B, D-1082; the rules are `waitForImage.ts`'s). The press reads the
 * clipboard once — the browser's question, the baseline — and arms; while armed, the window's `focus` and the page shown
 * again each read it once (none in flight), and a new picture goes down the paste's own path (`onFiles`: the form's
 * `addFiles`, the same staging, size rule and refusals) and disarms. Esc in the card disarms and is taken; a paste of his
 * own (Ctrl+V) ends the wait; leaving the card unmounts this and nothing is read or attached after. **No listener is on
 * the page while it is off.**
 */
export function useWaitForImage(reader: Pick<Clipboard, 'read'> | null, onFiles: (files: File[]) => void, onReject: (notice: ImageNotice) => void): WaitForImage {
  const [state, setState] = useState<WaitState>(WAIT_OFF)
  const current = useRef<WaitState>(WAIT_OFF)
  const anchor = useRef<HTMLButtonElement>(null)
  const handlers = useRef({ onFiles, onReject })
  useEffect(() => { handlers.current = { onFiles, onReject } })
  const set = useCallback((next: WaitState): void => {
    current.current = next
    setState(next)
  }, [])
  // The card left: whatever read is on its way finds the box off, and attaches nothing.
  useEffect(() => () => { current.current = WAIT_OFF }, [])

  const armed = state.phase === 'armed'
  useEffect(() => {
    if (!armed || reader === null) return
    const readOnReturn = async (): Promise<void> => {
      const now = current.current
      if (now.phase !== 'armed' || !readsOnReturn(now, { focused: document.hasFocus(), visible: document.visibilityState === 'visible' })) return
      set({ ...now, reading: true })
      const read = await readClipboardImages(reader)
      const file = read.state === 'files' ? read.files[0] : undefined
      const signature = file === undefined ? null : await imageSignature(file)
      const after = current.current
      if (after.phase !== 'armed') return // disarmed while it read: Esc, a press, the card left
      if (file !== undefined && onReturnRead(after.baseline, signature) === 'attach') {
        set(WAIT_OFF)
        handlers.current.onFiles([file])
      } else set({ ...after, reading: false })
    }
    const onReturn = (): void => { void readOnReturn() }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !escDisarms(event.target instanceof Element ? event.target : null, anchor.current?.closest('dialog') ?? null)) return
      event.preventDefault()
      set(WAIT_OFF)
    }
    // He pasted it himself (Ctrl+V): the wait is over — else the next return would bring the same picture in twice.
    const onPaste = (): void => { set(WAIT_OFF) }
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    // On its way down, before the dialog's own Esc — which then sees it taken and stays open (D-574).
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('paste', onPaste, true)
    return () => {
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('paste', onPaste, true)
    }
  }, [armed, reader, set])

  const toggle = useCallback((): void => {
    if (reader === null) return
    if (current.current.phase !== 'off') {
      set(WAIT_OFF)
      return
    }
    set({ phase: 'arming' })
    void (async () => {
      const read = await readClipboardImages(reader)
      if (current.current.phase !== 'arming') return
      if (read.state === 'denied') {
        set(WAIT_OFF)
        handlers.current.onReject('clipboardDenied')
        return
      }
      const first = read.state === 'files' ? read.files[0] : undefined
      const baseline = first === undefined ? null : await imageSignature(first)
      if (current.current.phase === 'arming') set({ phase: 'armed', baseline, reading: false })
    })()
  }, [reader, set])
  // «از پنجره» takes the focus to the browser's chooser; its return must not read the clipboard (D-1083).
  const disarm = useCallback((): void => { set(WAIT_OFF) }, [set])

  return { armed, toggle, anchor, disarm }
}
