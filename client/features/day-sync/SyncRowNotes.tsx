import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Measurement } from '../../../shared/clock-history.ts'
import type { SyncRow } from '../../../shared/day-sync/proposal.ts'
import { formatMinor } from '../../../shared/money.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { clockTime, clockTimeSeconds } from '../cards/time.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import styles from './SyncDay.module.css'

/*
 * The lines under a sync row (23B-1; a result's settle note since 23B-1d) — lifted out of `SyncRows.tsx` when the
 * result rows took it past the ~250-line ratchet.
 */

/** The hashtag of the kind a row's kind settles — `#trade` for a `#result` — from the registry. */
export function settledHashtag(row: SyncRow): string {
  const settled = getCardKind(row.kind).settles
  return settled === null ? '' : getCardKind(settled).hashtag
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
  const hashtag = getCardKind(row.kind).hashtag
  const named = (columns: readonly (keyof typeof words.column)[]) => columns.map((column) => words.column[column]).join(', ')
  const kept = (row.link?.keeps ?? []).map(({ column, typed }) =>
    typeof typed === 'number' && column !== 'mt5_ticket' ? `${words.column[column]} ${formatMinor(typed)} ${currency}` : words.column[column],
  )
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
      {row.twin !== null && <p className={styles.note}>{words.twin(hashtag, clockTime(row.twin.occurred_at))}</p>}
      {row.link !== null && row.link.fills.length > 0 && <p className={styles.note}>{words.fills(named(row.link.fills))}</p>}
      {kept.length > 0 && <p className={styles.note}>{words.keeps(kept.join(', '))}</p>}
      {row.settles !== null && 'opening' in row.settles && (
        <p className={styles.note} data-sync-settles={row.settles.opening}>
          {row.settles.opening === 'unread'
            ? words.noTrade(settledHashtag(row))
            : row.settles.opening === 'before-opened'
              ? words.beforeOpened(settledHashtag(row), row.settles.day)
              : words.tradeNotInJournal(settledHashtag(row), row.settles.day)}
        </p>
      )}
      {row.deleted !== null && (
        <p className={styles.note} data-sync-deleted>
          {(row.deleted.destroyed === true ? words.destroyed : words.deleted)(hashtag, `${row.deleted.deleted_at.slice(0, 10)} ${clockTime(row.deleted.deleted_at)}`)}
        </p>
      )}
    </>
  )
}
