import { useEffect, useRef, useState } from 'react'

import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { clipboardValueOf, COPY_FIELDS, type CopyField, type CopySource } from './clipboardValue.ts'
import { RISK_WORDS } from './locale/index.ts'
import styles from './CopyFigure.module.css'

type CopyState = 'idle' | 'copied' | 'failed'

/** How long each outcome stays on the icon. A failure stays longer: it has to be read, not just glimpsed. */
const HOLD_MS: Record<Exclude<CopyState, 'idle'>, number> = { copied: 1200, failed: 5000 }

/**
 * **One figure of a saved plan, onto the clipboard** (14b, D-207) — so the order ticket is pasted, not retyped.
 *
 * - **What is copied** is `clipboardValueOf` and nothing else: never the figure's rendered text.
 * - **The card does not open.** It is a real `<button>`, which `OWN_CLICK_SELECTOR` already excludes from the card's
 *   click surface (`cardClick.ts`) — the rule that exists so a new control needs no second mechanism.
 * - **A failure is said out loud.** `writeText` can reject, and `navigator.clipboard` is absent outside a secure
 *   context (anything but localhost or HTTPS). Silence there means he pastes whatever the clipboard held before —
 *   the previous figure, into the wrong box — so a failure is an alert that says exactly that.
 * - **Nothing on the card moves.** The icon is laid over the figure's label and shown only while the figure is
 *   pointed at, has keyboard focus, or is showing an outcome (`PositionSummary.module.css`, `.revealing`); the
 *   messages float beneath it. The icon is `aria-hidden` and the button is named by `aria-label`, so until something
 *   happens the figure's text is still `Entry4400.00` (`column.spec.ts`).
 */
export function CopyFigure({ field, card, instrument }: { field: CopyField; card: CopySource; instrument: Pick<Instrument, 'price_scale'> }) {
  const words = useWords(RISK_WORDS).copy
  const [state, setState] = useState<CopyState>('idle')
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(0)
  useEffect(() => () => { window.clearTimeout(timer.current) }, [])

  const value = clipboardValueOf(field, card, instrument)
  if (value === null) return null

  /**
   * Only the latest click may speak. A second click while the first write is still pending would otherwise leave the
   * first one's timer running, and a 1.2 s "copied" hold could end a later failure's 5 s alert early
   * (`data-integrity-reviewer`, 14b).
   */
  async function copy(text: string): Promise<void> {
    const call = ++latest.current
    window.clearTimeout(timer.current)
    const outcome = await writeToClipboard(text)
    if (call !== latest.current) return
    setState(outcome)
    timer.current = window.setTimeout(() => { setState('idle') }, HOLD_MS[outcome])
  }

  return (
    // The first two figures open their messages towards the end, the last two towards the start, so a message stays
    // on the card whichever edge of the ledger it starts from.
    <span className={styles.anchor} data-align={COPY_FIELDS.indexOf(field) < COPY_FIELDS.length / 2 ? 'start' : 'end'}>
      <button
        type="button"
        className={styles.copy}
        data-copy
        data-state={state}
        aria-label={words[field]}
        onClick={() => void copy(value)}
      >
        <Icon state={state} />
      </button>
      {/* Present and empty from the start, so the announcement is heard when the text arrives. */}
      <span role="status" className={state === 'copied' ? styles.bubble : styles.quiet}>
        {state === 'copied' ? words.done : ''}
      </span>
      {state === 'failed' && (
        <span role="alert" className={`${styles.bubble} ${styles.failed}`}>
          {words.failed}
        </span>
      )}
    </span>
  )
}

async function writeToClipboard(text: string): Promise<Exclude<CopyState, 'idle'>> {
  // The DOM types promise a clipboard; a page served over plain HTTP from another machine has none.
  const clipboard = (navigator as Partial<Navigator>).clipboard
  if (clipboard === undefined) return 'failed'
  try {
    await clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/** Two sheets, a tick, or a bang — drawn in `currentColor`, the same 16px box in every state. */
function Icon({ state }: { state: CopyState }) {
  return (
    <svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      {state === 'idle' && (
        <>
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" />
        </>
      )}
      {state === 'copied' && <path d="M3 8.5l3 3 7-7" />}
      {state === 'failed' && <path d="M8 3v6M8 12.5v.5" />}
    </svg>
  )
}
