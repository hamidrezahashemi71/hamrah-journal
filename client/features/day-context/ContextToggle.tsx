import type { Resource } from '../../app/useResource.ts'

import type { DayContextsView } from '../../../shared/schemas/day-context.ts'
import { useNoInstrument } from '../terminal/checklist/NoInstrument.tsx'
import { ContextRow } from './ContextRow.tsx'
import styles from './ContextToggle.module.css'

/**
 * **«ساختار روز» — one row per symbol of the day** (CTX-1, D-559; DAY-SYMBOLS-1, D-1218): the header's control, one
 * `ContextRow` for each symbol the view lists, the day's own first.
 *
 * - **A day that names one symbol draws one row**, with no wrapper. On an account that defines more than one instrument it
 *   names its symbol too (D-1250); on an account with one instrument it is exactly as before the symbols.
 * - **A day that names more draws them stacked in one grid** whose columns every row shares (`subgrid`), so the choices
 *   align to the pixel. Each row draws its symbol after the label cell; only the first draws the label. The proposal,
 *   its «پذیرفتن» and the re-check sit on the proposal's symbol's row only.
 * - Each row's call is that symbol's (`callsFor`): another symbol's call never shows on it, never answers its proposal.
 *
 * Its name stays the one `HeaderCalls` imports, and it reads the instrument cause the rows need, so every import across
 * a feature's edge stays where it was (MOD-0).
 */
export function ContextToggle({ accountId, day, calls }: { accountId: string; day: string; calls: Resource<DayContextsView | null> }) {
  const noInstrument = useNoInstrument() // TERM-1 item 4: the clock's cause is the strip's one line
  const symbols = calls.data?.symbols ?? []
  if (symbols.length <= 1) {
    const variant = calls.data?.several_defined === true ? 'single-named' : 'single'
    return <ContextRow accountId={accountId} day={day} calls={calls} symbol={symbols[0] ?? null} variant={variant} noInstrument={noInstrument} />
  }
  return (
    <div className={styles.rows} data-context-rows={symbols.length}>
      {symbols.map((symbol, index) => (
        <ContextRow key={symbol} accountId={accountId} day={day} calls={calls} symbol={symbol} variant={index === 0 ? 'first-of-many' : 'next-of-many'} noInstrument={noInstrument} />
      ))}
    </div>
  )
}
