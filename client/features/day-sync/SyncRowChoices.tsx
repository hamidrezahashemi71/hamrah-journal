import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { HandWrittenTwin, SyncRow } from '../../../shared/day-sync/proposal.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { clockTime, clockTimeSeconds } from '../cards/time.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import type { Picks } from './picks.ts'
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
  const source = getCardKind(row.kind).linkedFrom
  if (source === null) return null
  return (
    <label className={styles.choice} data-sync-plan-twin>
      <input type="checkbox" checked={checked && !disabled} disabled={disabled} onChange={(event) => { onPlan(row.ticket, event.target.checked) }} />
      {words.planTwin(getCardKind(source).hashtag, clockTime(twin.occurred_at))}
    </label>
  )
}

/**
 * **"Leg 2 of the pyramid that began at 12:00"** — what the deals say of a trade opened while an earlier leg was open
 * (5L-B2, Addendum B §7). Ticked by default: it is MetaTrader's own answer. Unticked, the card is written as the first
 * leg of a pyramid of its own. Said of a card being written — a skipped row writes none, and a linked card takes no
 * pyramid from the sync — so it is off beside either.
 */
export function AddChoice({ row, picks, notAdds, onAdd }: {
  row: SyncRow
  picks: Picks
  notAdds: ReadonlySet<string>
  onAdd: (ticket: string, isAdd: boolean) => void
}) {
  const words = useWords(DAY_SYNC_WORDS)
  if (row.add === null) return null
  const written = picks.get(row.ticket) === 'write'
  return (
    <label className={styles.choice} data-sync-add>
      <input type="checkbox" checked={written && !notAdds.has(row.ticket)} disabled={!written} onChange={(event) => { onAdd(row.ticket, event.target.checked) }} />
      {words.add(String(row.add.leg_index), clockTimeSeconds(row.add.began_broker_time))}
    </label>
  )
}
