import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { CardKindId } from '../../../shared/card-kinds/types.ts'
import type { Measurement } from '../../../shared/clock-history.ts'
import type { BlankFillColumn, SyncRow } from '../../../shared/day-sync/proposal.ts'
import { formatMinor } from '../../../shared/money.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useKindNoun } from '../cards/kinds/index.ts'
import { clockTime, clockTimeSeconds } from '../cards/time.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import styles from './SyncDay.module.css'

/*
 * The lines under a sync row (23B-1; a result's settle note since 23B-1d) — lifted out of `SyncRows.tsx` when the
 * result rows took it past the ~250-line ratchet.
 */

/** The kind a row's kind settles — the trade for a result — as a sentence's noun (UX-11 item 5, §137 Q4: no hashtag). */
export function settledNoun(row: SyncRow, nounOf: (kind: CardKindId) => string): string {
  const settled = getCardKind(row.kind).settles
  return settled === null ? '' : nounOf(settled)
}

/**
 * **"Clock assumed"** — and, on a read that could not measure the clock, the date of the stored measurement every row
 * was placed by (D-380), so the note names what it assumed.
 */
export function ClockAssumedNote({ from }: { from: Measurement | null }) {
  const words = useWords(DAY_SYNC_WORDS)
  return <p className={styles.note} data-sync-clock-assumed>{from === null ? words.clockAssumed : words.clockAssumedFrom(from.broker_day)}</p>
}

/** The lines under a row: a clock assumed for its date, why it is not ticked, and what a link would fill and keep. */
export function RowNotes({ row, currency, clockFrom }: { row: SyncRow; currency: string; clockFrom: Measurement | null }) {
  const words = useWords(DAY_SYNC_WORDS)
  const nounOf = useKindNoun()
  const kindName = nounOf(row.kind)
  // The position rides with the ticket that names its deal (0023) — one identity, so it is not named beside it.
  const isNamed = (column: BlankFillColumn): column is keyof typeof words.column => column !== 'mt5_position_ticket'
  const fills = (row.link?.fills ?? []).filter(isNamed).map((column) => words.column[column])
  const kept = (row.link?.keeps ?? []).flatMap(({ column, typed }) => {
    if (!isNamed(column)) return []
    return [typeof typed === 'number' && column !== 'mt5_ticket' ? `${words.column[column]} ${formatMinor(typed)} ${currency}` : words.column[column]]
  })
  return (
    <>
      {row.clock_assumed && <ClockAssumedNote from={clockFrom} />}
      {row.closure !== null && (
        <p className={styles.note} data-sync-ended={row.closure.state}>
          {words.endedOrder(words.ended[row.closure.state], clockTimeSeconds(row.closure.broker_time))}
        </p>
      )}
      {row.opening_sum !== null && (
        <p className={styles.note} data-sync-opening-sum>
          {words.openingSum(`${formatMinor(row.opening_sum.sum_minor)} ${currency}`, `${formatMinor(row.opening_sum.initial_minor)} ${currency}`)}
        </p>
      )}
      {/* A look-alike is named and left unticked; an order that IS his plan says so, and is linked by default (PLAN-1). */}
      {row.twin !== null && (row.choice === 'link'
        ? <p className={styles.note} data-sync-plan-match>{words.matchesPlan(clockTime(row.twin.occurred_at))}</p>
        : <p className={styles.note}>{words.twin(kindName, clockTime(row.twin.occurred_at))}</p>)}
      {fills.length > 0 && <p className={styles.note}>{words.fills(fills.join(', '))}</p>}
      {kept.length > 0 && <p className={styles.note}>{words.keeps(kept.join(', '))}</p>}
      {row.settles !== null && 'opening' in row.settles && (
        <p className={styles.note} data-sync-settles={row.settles.opening}>
          {row.settles.opening === 'unread'
            ? words.noTrade(settledNoun(row, nounOf))
            : row.settles.opening === 'before-opened'
              ? words.beforeOpened(settledNoun(row, nounOf), row.settles.day)
              : words.tradeNotInJournal(settledNoun(row, nounOf), row.settles.day)}
        </p>
      )}
      {row.deleted !== null && (
        <p className={styles.note} data-sync-deleted>
          {(row.deleted.destroyed === true ? words.destroyed : words.deleted)(kindName, `${row.deleted.deleted_at.slice(0, 10)} ${clockTime(row.deleted.deleted_at)}`)}
        </p>
      )}
    </>
  )
}
