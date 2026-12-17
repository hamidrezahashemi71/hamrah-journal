import { useWords } from '../../../app/locale/useWords.ts'
import { RISK_WORDS } from './locale/index.ts'
import { NoInstrumentLine, useNoInstrument } from '../../terminal/checklist/NoInstrument.tsx'
import styles from './Risk.module.css'

/**
 * **The sentences a position form says instead of boxes it cannot offer yet** — no instruments, no symbol
 * picked, no balance. Moved out of `RiskFields.tsx` on day 22 (D-305), when the third of them would have
 * taken that file past its ceiling; they share nothing with the boxes but the stylesheet.
 */

/** This account defines no symbol yet (0027: a new account has none). The sentence says where to define one. */
export function NoInstruments() {
  const words = useWords(RISK_WORDS).fields
  // TERM-1 item 4: inside the day view, the one line of its cause, with the way to the checklist's instrument row.
  return useNoInstrument() ? <NoInstrumentLine place="card-form" /> : <p className={styles.unavailable}>{words.noInstruments}</p>
}

/**
 * **No symbol is chosen, so the prices have no format yet** (D-273, D-305). Said once under the price
 * row rather than as three identical hints; each inert box points at it by `aria-describedby`.
 */
export function PickSymbolFirst({ id }: { id: string }) {
  const words = useWords(RISK_WORDS).position
  return <p className={styles.unavailable} id={id}>{words.pickSymbolFirst}</p>
}

/**
 * The balance has not arrived, so a percentage has nothing to be a percentage **of**.
 *
 * Said out loud rather than sized against zero. A prop account can genuinely sit at zero, so an
 * unknown balance and an empty one cannot share a value — and a form that quietly answered "even
 * the smallest lot risks more than that" would be blaming the stop for a request that never landed.
 * The prices above still work and still save; only the sizing waits.
 */
export function NoBalance() {
  const words = useWords(RISK_WORDS).fields
  return <p className={styles.unavailable}>{words.noBalance}</p>
}

/**
 * **«پیش‌فرض نماد»** under the risk %, while the percent is still his frame's for the symbol (RISK-FRAME-1, D-1207; law P2:
 * every prefilled figure says where it came from). Nothing with no frame — 1.00 % reads as it always did — nor once he
 * typed a percent or a size. Text only, nothing focusable, in the source labels' look.
 */
export function RiskDefaultNote({ shown }: { readonly shown: boolean }) {
  const words = useWords(RISK_WORDS).fields
  return shown ? <span className={styles.source} dir="auto" data-source="symbol-default">{words.symbolDefault}</span> : null
}
