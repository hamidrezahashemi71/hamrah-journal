import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { HandWrittenTwin, SyncRow } from '../../../shared/day-sync/proposal.ts'
import { legsAfter } from '../../../shared/day-sync/renumber.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useKindNoun } from '../cards/kinds/index.ts'
import { clockTime, clockTimeSeconds } from '../cards/time.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import { notAddsOf, type Picks } from './picks.ts'
import styles from './SyncDay.module.css'

/**
 * The two opt-in ticks a preview row may carry under its own choice — beside `SyncRows`, which reached its length
 * ceiling when the second one arrived (5L-B2).
 */

/**
 * **"Taken from your #plan of 15:21"** — his own plan, offered for a deal no ticket links to one (D-326). Never ticked
 * by default, and off while the row itself is skipped: a plan link needs a card to land on.
 */
export function PlanTwin({ row, twin, checked, disabled, onPlan }: {
  row: SyncRow
  twin: HandWrittenTwin
  checked: boolean
  disabled: boolean
  onPlan: (ticket: string, on: boolean) => void
}) {
  const words = useWords(DAY_SYNC_WORDS)
  const nounOf = useKindNoun()
  const source = getCardKind(row.kind).linkedFrom
  if (source === null) return null
  return (
    <label className={styles.choice} data-sync-plan-twin>
      <input type="checkbox" checked={checked && !disabled} disabled={disabled} onChange={(event) => { onPlan(row.ticket, event.target.checked) }} />
      {words.planTwin(nounOf(source), clockTime(twin.occurred_at))}
    </label>
  )
}

/**
 * **"Leg 2 of the pyramid that began at 12:00"** — what the deals say of a trade opened while an earlier leg was open
 * (5L-B2, Addendum B §7). Ticked by default: it is MetaTrader's own answer. Unticked, the card is written as the first
 * leg of a pyramid of its own, and the legs after it close up — each tick says the leg as it will be written (D-422).
 * Said of a card being written — a skipped row writes none, and a linked card takes no
 * pyramid from the sync — so it is off beside either.
 */
export function AddChoice({ row, rows, picks, notAdds, onAdd }: {
  row: SyncRow
  /** Every row of the preview: a leg's number depends on the rows before it that he said are not adds (D-422). */
  rows: readonly SyncRow[]
  picks: Picks
  notAdds: ReadonlySet<string>
  onAdd: (ticket: string, isAdd: boolean) => void
}) {
  const words = useWords(DAY_SYNC_WORDS)
  if (row.add === null) return null
  const written = picks.get(row.ticket) === 'write'
  // The leg as it will be written: of 1, 2, 3 whose second he refused, the third reads "Leg 2". A refused row keeps its own.
  const leg = notAdds.has(row.ticket) ? row.add.leg_index : (legsAfter(rows, notAddsOf(rows, picks, notAdds)).get(row.ticket)?.leg_index ?? row.add.leg_index)
  return (
    <label className={styles.choice} data-sync-add>
      <input type="checkbox" checked={written && !notAdds.has(row.ticket)} disabled={!written} onChange={(event) => { onAdd(row.ticket, event.target.checked) }} />
      {words.add(String(leg), clockTimeSeconds(row.add.began_broker_time))}
    </label>
  )
}
