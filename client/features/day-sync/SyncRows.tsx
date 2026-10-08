import type { ReactNode } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { DaySyncProposal, RowRefusal, SyncRow } from '../../../shared/day-sync/proposal.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { clockTime } from '../cards/time.ts'
import { formatLots } from '../cards/risk/format.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { FILL_WORDS } from '../fill/locale/index.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import styles from './SyncDay.module.css'

type Proposal = Extract<DaySyncProposal, { ok: true }>

/**
 * **The preview's rows** (23A-2): what would be written, each with its tick; then what is already in the journal,
 * what is refused and why, and what is read but not synced yet — every broker fact accounted for, none silently.
 * Figures go through the card's own formatters (D-242), so a synced card and its preview row read the same.
 */
export function SyncRows({
  proposal,
  ticked,
  onToggle,
  currency,
}: {
  proposal: Proposal
  ticked: ReadonlySet<string>
  onToggle: (ticket: string) => void
  currency: string
}) {
  const words = useWords(DAY_SYNC_WORDS)
  const fill = useWords(FILL_WORDS)
  const risk = useWords(RISK_WORDS)

  const refusalText = (row: RowRefusal): ReactNode => {
    const { refusal } = row
    switch (refusal.reason) {
      case 'unknown-symbol':
        return fill.unknownSymbol(refusal.symbol)
      case 'scale-mismatch':
        return fill.scaleMismatch(refusal.symbol, String(refusal.terminalScale), String(refusal.journalScale))
      case 'fee-charged':
        return fill.deals.feeCharged(`${formatMinor(refusal.fee_minor)} ${currency}`)
      case 'not-an-opening-deal':
        return fill.deals.notAnOpening(row.symbol)
      case 'ticket-taken':
        return fill.deals.alreadyRecorded(refusal.ticket)
      case 'no-entry':
        return words.noEntry(row.ticket)
      case 'symbol-unreadable':
        return words.orderUnreadable(row.ticket, row.symbol)
      case 'unconvertible':
        return words.orderUnconvertible(row.ticket, refusal.detail)
    }
  }

  const figures = (row: SyncRow) => {
    const { columns } = row
    const cost = columns.commission_minor === undefined || columns.commission_minor === null
      ? null
      : `${formatMinor(columns.commission_minor)} ${currency}`
    return (
      <span className={styles.figures}>
        <bdi dir="ltr">{clockTime(columns.occurred_at)}</bdi>{' '}
        <bdi dir="ltr">{columns.symbol ?? ''}</bdi>{' '}
        {columns.direction === 'LONG' ? risk.fields.long : risk.fields.short}{' '}
        <bdi dir="ltr">{columns.volume_lots_hundredths == null ? '' : formatLots(columns.volume_lots_hundredths)}</bdi>{' '}
        <bdi dir="ltr">{columns.entry_price_scaled == null ? '' : formatScaled(columns.entry_price_scaled, row.scale)}</bdi>
        {cost !== null && <> · <bdi dir="ltr">{cost}</bdi></>}
        {row.plan !== null && <> · {words.fromPlan}</>}
      </span>
    )
  }

  return (
    <>
      {proposal.rows.length === 0 ? (
        <p className={styles.muted} role="status">{words.nothingToWrite}</p>
      ) : (
        <ul className={styles.rows}>
          {proposal.rows.map((row) => (
            <li className={styles.row} key={row.ticket} data-sync-row={row.ticket}>
              <label className={styles.pick}>
                <input type="checkbox" checked={ticked.has(row.ticket)} onChange={() => { onToggle(row.ticket) }} />
                <span className={styles.hashtag}><bdi dir="ltr">{getCardKind(row.kind).hashtag}</bdi></span>
                <span className={styles.ticket}><bdi dir="ltr">{row.ticket}</bdi></span>
                {figures(row)}
              </label>
              {row.twin !== null && <p className={styles.note}>{words.twin(clockTime(row.twin.occurred_at))}</p>}
            </li>
          ))}
        </ul>
      )}

      {proposal.refused.length > 0 && (
        <ul className={styles.rows}>
          {proposal.refused.map((row) => (
            <li className={styles.refusal} key={row.ticket} data-sync-refused={row.ticket} role="status">
              {refusalText(row)}
            </li>
          ))}
        </ul>
      )}

      {proposal.synced.length > 0 && <p className={styles.muted}>{words.synced(proposal.synced.length)}</p>}
      {(proposal.not_yet.ended_orders > 0 || proposal.not_yet.closing_deals > 0) && (
        <p className={styles.muted}>{words.notYet(proposal.not_yet.ended_orders, proposal.not_yet.closing_deals)}</p>
      )}
    </>
  )
}
