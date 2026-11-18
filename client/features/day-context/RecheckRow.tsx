import type { DayContextValue, RecheckAnswer } from '../../../shared/schemas/day-context.ts'
import { moveText, ratioText } from '../../../shared/sp2l/context-text.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { DAY_CONTEXT_WORDS } from './locale/index.ts'
import styles from './ContextToggle.module.css'

/** Where the re-check stands: not asked, being measured, or answered — `changed` when an adoption found a newer reading. */
export type RecheckState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'measuring' }
  | { readonly phase: 'shown'; readonly answer: RecheckAnswer; readonly changed: boolean }

/** The call «پذیرفتن» would make: a measured label that is not already the call in force, on a day that takes a call. */
export function recheckAccept(answer: RecheckAnswer, current: DayContextValue | null, editable: boolean): DayContextValue | null {
  return answer.ok && answer.label !== null && answer.label !== current && editable ? answer.label : null
}

/**
 * **«بررسی دوبارهٔ ساختار»'s answer, on its own row** (UX-10B item 8, D-1019): what the last closed M5 bars measured, said as
 * a description of the session so far and never as a forecast. Drawn only after his press, so the header keeps its
 * height until he asks. Nothing here changes the day: only «پذیرفتن» does, and only by his press.
 */
export function RecheckRow({ state, current, editable, saving, onAccept, onClose }: {
  state: RecheckState
  current: DayContextValue | null
  editable: boolean
  saving: boolean
  onAccept: (context: DayContextValue) => void
  onClose: () => void
}) {
  const words = useWords(DAY_CONTEXT_WORDS)
  if (state.phase === 'idle') return null
  if (state.phase === 'measuring') return <span className={styles.recheckRow} role="status" data-context-recheck="measuring">{words.recheck.measuring}</span>

  const { answer, changed } = state
  const accept = recheckAccept(answer, current, editable)
  return (
    <span className={styles.recheckRow} role="status" data-context-recheck={answer.ok ? (answer.label ?? 'UNKNOWN') : answer.reason}>
      {changed && <span data-context-recheck-changed>{words.recheck.changed}</span>}
      {answer.ok ? (
        <span>
          {words.recheck.lead(answer.m5_bars, answer.through)}{' '}
          {answer.label === null || answer.ratio_bp === null || answer.move_atr_hundredths === null ? words.proposal.unknown : (
            <>
              {words.proposal.labels[answer.label]}{' '}
              <bdi dir="ltr" className="tabular">{words.proposal.figures(answer.symbol, ratioText(answer.ratio_bp), moveText(answer.move_atr_hundredths))}</bdi>
            </>
          )}
          {' — '}{words.recheck.caveat}
        </span>
      ) : <span>{words.recheck.reason[answer.reason]}</span>}
      {accept !== null && <Button size="sm" variant="ghost" disabled={saving} onClick={() => { onAccept(accept) }} data-context-recheck-accept>{words.proposal.accept}</Button>}
      <Button size="sm" variant="ghost" onClick={onClose} data-context-recheck-close>{words.recheck.close}</Button>
    </span>
  )
}
