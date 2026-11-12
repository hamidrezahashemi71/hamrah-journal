import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { autosaveNote } from './api.ts'
import { readAutosaveSeconds, startAutosave, type AutosaveRun, type AutosaveStatus } from './autosave.ts'
import type { NoteText } from './doc.ts'

/**
 * **The autosave's clock, for one open editor** (NOTE-1A) — `startAutosave` with this browser's interval, started once and
 * stopped when the editor closes. It reads the latest of everything at each tick, never what a render once captured.
 */
export function useAutosave(now: {
  cardId: string | null
  text: NoteText
  /** What was last written, read at the tick — a ref, never a render's copy (the re-review's N2). */
  written: () => NoteText
  /** True while a save is in flight: no tick writes then (m3). */
  paused: () => boolean
  onWritten: (text: NoteText, updatedAt: string) => void
}): { status: AutosaveStatus; idle: () => Promise<void> } {
  const [status, setStatus] = useState<AutosaveStatus>({ state: 'idle' })
  const latest = useRef(now)
  const run = useRef<AutosaveRun | null>(null)
  useLayoutEffect(() => { latest.current = now })
  useEffect(() => {
    const started = startAutosave({
      seconds: readAutosaveSeconds(),
      current: () => ({ ...latest.current, written: latest.current.written(), paused: latest.current.paused() }),
      write: autosaveNote,
      onWritten: (text, updatedAt) => { latest.current.onWritten(text, updatedAt) },
      onStatus: setStatus,
      now: () => new Date(),
    })
    run.current = started
    return () => {
      started.stop()
      run.current = null
    }
  }, [])
  return { status, idle: () => run.current?.idle() ?? Promise.resolve() }
}
