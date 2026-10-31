import { useEffect, useRef, useState } from 'react'

import type { Instrument } from '../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useToast } from '../../../design/index.ts'
import { writeToClipboard, type CopyOutcome } from '../../../app/clipboard.ts'
import { clipboardValueOf, type CopyField, type CopySource } from './clipboardValue.ts'
import { RISK_WORDS } from './locale/index.ts'
import styles from './CopyFigure.module.css'

type CopyState = 'idle' | CopyOutcome

/** How long each outcome stays on the icon. A failure stays longer: it has to be seen, not just glimpsed. */
const HOLD_MS: Record<Exclude<CopyState, 'idle'>, number> = { copied: 1500, failed: 5000 }

/**
 * **One figure of a saved plan, onto the clipboard** (14b, D-207) — so the order ticket is pasted, not retyped.
 *
 * - **What is copied** is `clipboardValueOf` and nothing else: never the figure's rendered text.
 * - **The card does not open.** It is a real `<button>`, which `OWN_CLICK_SELECTOR` already excludes from the card's
 *   click surface (`cardClick.ts`) — the rule that exists so a new control needs no second mechanism.
 * - **A failure is said out loud.** `writeText` can reject, and `navigator.clipboard` is absent outside a secure
 *   context (anything but localhost or HTTPS). Silence there means he pastes whatever the clipboard held before —
 *   the previous figure, into the wrong box — so a failure is an error toast that says exactly that, and stays until
 *   closed (D-818); a copy that went through is a success toast.
 * - **Nothing on the card moves.** The icon is laid over the figure's label and shown only while the figure is
 *   pointed at, has keyboard focus, or is showing an outcome (`PositionSummary.module.css`, `.revealing`). The icon is
 *   `aria-hidden` and the button is named by `aria-label`, so the figure's text is always `Entry4400.00`
 *   (`column.spec.ts`).
 */
export function CopyFigure({ field, card, instrument }: { field: CopyField; card: CopySource; instrument: Pick<Instrument, 'price_scale'> }) {
  const words = useWords(RISK_WORDS).copy
  const [state, setState] = useState<CopyState>('idle')
  const say = useToast()
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef(0)
  useEffect(() => () => { window.clearTimeout(timer.current) }, [])

  const value = clipboardValueOf(field, card, instrument)
  if (value === null) return null

  /**
   * Only the latest click may speak. A second click while the first write is still pending would otherwise leave the
   * first one's timer running, and a 1.5 s "copied" hold could end a later failure's 5 s hold early
   * (`data-integrity-reviewer`, 14b).
   */
  async function copy(text: string): Promise<void> {
    const call = ++latest.current
    window.clearTimeout(timer.current)
    const outcome = await writeToClipboard(text)
    if (call !== latest.current) return
    setState(outcome)
    say(outcome === 'copied' ? { key: 'copy-figure', tone: 'success', text: words.done } : { key: 'copy-figure', tone: 'error', text: words.failed })
    timer.current = window.setTimeout(() => { setState('idle') }, HOLD_MS[outcome])
  }

  return (
    <span className={styles.anchor}>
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
    </span>
  )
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
