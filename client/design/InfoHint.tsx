import { useWords } from '../app/locale/useWords.ts'
import { COMMON_WORDS } from './locale/index.ts'
import { Tooltip } from './Tooltip.tsx'
import styles from './InfoHint.module.css'

/**
 * **A field's hint as a small (i) beside its label** (UX-6A item 6, D-814): «حداکثر 20 نویسه» and its kind no longer
 * stand as a line under one box, which put that box's input a line higher than its neighbours'. The text opens in the
 * shared `Tooltip` on hover and on focus. Warnings, live figures and errors are not hints: they stay as text under the
 * field (`Field`'s `note` and `error`).
 *
 * With an `id`, the text also stays in the page, visually hidden, under it: the control's `aria-describedby` points at
 * it, so a screen reader still reads the hint with the box while the tooltip is closed — Radix describes only its own
 * trigger, and only while open. Without one (beside a group's legend, which the hidden text would only lengthen), the
 * (i) itself is what is focused to hear it.
 */
export function InfoHint({ id, text }: { id?: string; text: string }) {
  const words = useWords(COMMON_WORDS)
  return (
    <>
      <Tooltip text={text}>
        <button type="button" className={styles.info} aria-label={words.hint} {...(id === undefined ? {} : { 'aria-describedby': id })} data-info-hint>
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <circle cx="8" cy="8" r="6.5" />
            <path d="M8 7.25v4" />
            <circle cx="8" cy="4.75" r="0.5" fill="currentColor" stroke="none" />
          </svg>
        </button>
      </Tooltip>
      {id !== undefined && <span id={id} className={styles.text}>{text}</span>}
    </>
  )
}
