import type { ReadableStorage, WritableStorage } from '../../app/language.ts'
import type { NoteText } from './doc.ts'

/**
 * **The #note editor's autosave, as a clock and a decision** (NOTE-1A, the brief's item 2; D-966) — no React here, so the
 * tests drive it with fake timers. Every `seconds`, while the note exists on the server (a new one, after its first save —
 * the owner's ruling R4) and its text differs from what was last written, it writes the text: no history row (the seal
 * does that), and only over the text it last wrote (`expected`). The server finding another text there stops it for good;
 * any other failure says so and tries again on the next tick. One write at a time.
 */
export const AUTOSAVE_SECONDS = [15, 30, 60, 120] as const
export type AutosaveSeconds = (typeof AUTOSAVE_SECONDS)[number]
const DEFAULT_SECONDS: AutosaveSeconds = 30

/** Settings → «ژورنال» → «ذخیرهٔ خودکار یادداشت»: a preference of this browser, as the live quote's interval is (D-578). */
export const AUTOSAVE_STORAGE_KEY = 'hamrah.noteAutosave'

export function autosaveSecondsOf(stored: string | null): AutosaveSeconds {
  return AUTOSAVE_SECONDS.find((choice) => String(choice) === stored) ?? DEFAULT_SECONDS
}

const local = (): Storage => window.localStorage

export function readAutosaveSeconds(storage: () => ReadableStorage = local): AutosaveSeconds {
  try {
    return autosaveSecondsOf(storage().getItem(AUTOSAVE_STORAGE_KEY))
  } catch {
    return DEFAULT_SECONDS
  }
}

/** False when the browser refused it — the choice holds for this page, it just will not be remembered. */
export function writeAutosaveSeconds(seconds: AutosaveSeconds, storage: () => WritableStorage = local): boolean {
  try {
    storage().setItem(AUTOSAVE_STORAGE_KEY, String(seconds))
    return true
  } catch {
    return false
  }
}

/** One stored spelling of a list: none is null, each entry's keys in one order — as the server compares (`card-autosave.ts`). */
export const spelled = (list: readonly object[] | null): string =>
  list === null || list.length === 0 ? 'null' : JSON.stringify(list.map((entry) => Object.fromEntries(Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)))))

/** Whether two texts are the same — the words exactly, the marks and paragraphs as stored. */
export function sameNoteText(a: NoteText, b: NoteText): boolean {
  return a.body === b.body && spelled(a.body_marks) === spelled(b.body_marks) && spelled(a.body_blocks) === spelled(b.body_blocks)
}

export type AutosaveStatus =
  | { readonly state: 'idle' }
  | { readonly state: 'saved'; readonly at: Date }
  | { readonly state: 'failed' }
  | { readonly state: 'stopped' }

export type AutosaveOutcome = { readonly outcome: 'saved'; readonly updatedAt: string } | { readonly outcome: 'changed' } | { readonly outcome: 'failed' }

export interface AutosaveDriver {
  readonly seconds: number
  /**
   * What there is now: the note's id (null before its first save), the editor's text, what was last written — and whether
   * a save is in flight, when a tick writes nothing: its `expected` would be the text the save is replacing, and its 409 a
   * false «stopped» (`data-integrity-reviewer`'s m3).
   */
  readonly current: () => { readonly cardId: string | null; readonly text: NoteText; readonly written: NoteText; readonly paused?: boolean }
  readonly write: (cardId: string, text: NoteText, expected: NoteText) => Promise<AutosaveOutcome>
  readonly onWritten: (text: NoteText, updatedAt: string) => void
  readonly onStatus: (status: AutosaveStatus) => void
  readonly now: () => Date
}

export interface AutosaveRun {
  readonly stop: () => void
  /** Settles once no autosave is in flight — a save waits for it, so the two never write over each other. */
  readonly idle: () => Promise<void>
}

/** Starts the clock. */
export function startAutosave(driver: AutosaveDriver): AutosaveRun {
  let stopped = false
  let busy = false
  let inFlight: Promise<void> | null = null
  const timer = setInterval(() => {
    if (stopped || busy) return
    const { cardId, text, written, paused } = driver.current()
    if (paused === true || cardId === null || sameNoteText(text, written)) return
    busy = true
    inFlight = driver.write(cardId, text, written)
      .catch((): AutosaveOutcome => ({ outcome: 'failed' }))
      .then((result) => {
        if (stopped) return
        if (result.outcome === 'saved') {
          driver.onWritten(text, result.updatedAt)
          driver.onStatus({ state: 'saved', at: driver.now() })
        } else if (result.outcome === 'changed') {
          stopped = true
          clearInterval(timer)
          driver.onStatus({ state: 'stopped' })
        } else driver.onStatus({ state: 'failed' })
      })
      .finally(() => {
        busy = false
        inFlight = null
      })
  }, driver.seconds * 1000)
  return {
    stop: () => {
      stopped = true
      clearInterval(timer)
    },
    idle: () => inFlight ?? Promise.resolve(),
  }
}
