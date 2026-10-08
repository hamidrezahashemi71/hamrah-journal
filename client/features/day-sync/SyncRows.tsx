import type { ReactNode } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { DaySyncProposal, HandWrittenTwin, RowRefusal, SyncChoice, SyncRow } from '../../../shared/day-sync/proposal.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import { ticketNumber } from '../../../shared/schemas/primitives.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { BROKER_FACTS_WORDS } from '../cards/broker-facts/locale/index.ts'
import { clockTime, clockTimeSeconds } from '../cards/time.ts'
import { formatLots } from '../cards/risk/format.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { FILL_WORDS } from '../fill/locale/index.ts'
import { DAY_SYNC_WORDS } from './locale/index.ts'
import type { Picks } from './picks.ts'
import styles from './SyncDay.module.css'

type Proposal = Extract<DaySyncProposal, { ok: true }>

/**
 * **The preview's rows** (23A-2; links and deleted cards since 23B-1): what would be written, each with its
 * choice; then what is already in the journal, what is refused and why, and what is read but not synced yet —
 * every broker fact accounted for, none silently. Figures go through the card's own formatters (D-242), so a
 * synced card and its preview row read the same. A row shows his time and the broker's to the second, and the
 * ticket's bare number (D-325).
 */
export function SyncRows({
  proposal,
  picks,
  onChoose,
  withPlan,
  onPlan,
  currency,
}: {
  proposal: Proposal
  picks: Picks
  onChoose: (ticket: string, choice: SyncChoice) => void
  withPlan: ReadonlySet<string>
  onPlan: (ticket: string, on: boolean) => void
  currency: string
}) {
  const words = useWords(DAY_SYNC_WORDS)
  const fill = useWords(FILL_WORDS)
  const risk = useWords(RISK_WORDS)
  const broker = useWords(BROKER_FACTS_WORDS)

  const refusalText = (row: RowRefusal): ReactNode => {
    const { refusal } = row
    const ticket = ticketNumber(row.ticket)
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
        return fill.deals.alreadyRecorded(ticketNumber(refusal.ticket))
      case 'no-entry':
        return words.noEntry(ticket)
      case 'symbol-unreadable':
        return words.orderUnreadable(ticket, row.symbol)
      case 'unconvertible':
        return words.orderUnconvertible(ticket, refusal.detail)
    }
  }

  const figures = (row: SyncRow) => {
    const { columns } = row
    const cost = columns.commission_minor === undefined || columns.commission_minor === null
      ? null
      : `${formatMinor(columns.commission_minor)} ${currency}`
    return (
      <span className={styles.figures}>
        <bdi dir="ltr">{clockTimeSeconds(columns.occurred_at)}</bdi>{' '}
        <span className={styles.broker}>{broker.brokerClock} <bdi dir="ltr">{clockTimeSeconds(row.broker_time)}</bdi></span>{' '}
        <bdi dir="ltr">{columns.symbol ?? ''}</bdi>{' '}
        {columns.direction === 'LONG' ? risk.fields.long : risk.fields.short}{' '}
        <bdi dir="ltr">{columns.volume_lots_hundredths == null ? '' : formatLots(columns.volume_lots_hundredths)}</bdi>{' '}
        <bdi dir="ltr">{columns.entry_price_scaled == null ? '' : formatScaled(columns.entry_price_scaled, row.scale)}</bdi>
        {cost !== null && <> · <bdi dir="ltr">{cost}</bdi></>}
        {row.plan !== null && <> · {words.fromPlan}</>}
      </span>
    )
  }

  const heading = (row: SyncRow) => (
    <>
      <span className={styles.hashtag}><bdi dir="ltr">{getCardKind(row.kind).hashtag}</bdi></span>
      <span className={styles.ticket}><bdi dir="ltr">{ticketNumber(row.ticket)}</bdi></span>
      {figures(row)}
    </>
  )

  return (
    <>
      {proposal.rows.length === 0 ? (
        <p className={styles.muted} role="status">{words.nothingToWrite}</p>
      ) : (
        <ul className={styles.rows}>
          {proposal.rows.map((row) => (
            <li className={styles.row} key={row.ticket} data-sync-row={row.ticket}>
              {row.twin === null ? (
                <label className={styles.pick}>
                  <input
                    type="checkbox"
                    checked={picks.get(row.ticket) === 'write'}
                    onChange={(event) => { onChoose(row.ticket, event.target.checked ? 'write' : 'skip') }}
                  />
                  {heading(row)}
                </label>
              ) : (
                <TwinChoice row={row} twin={row.twin} choice={picks.get(row.ticket) ?? 'skip'} onChoose={onChoose}>{heading(row)}</TwinChoice>
              )}
              {row.plan_twin !== null && (
                <PlanTwin
                  row={row}
                  twin={row.plan_twin}
                  checked={withPlan.has(row.ticket)}
                  disabled={(picks.get(row.ticket) ?? 'skip') === 'skip'}
                  onPlan={onPlan}
                />
              )}
              <RowNotes row={row} currency={currency} />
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

/**
 * **A row beside a card he typed**: three plain choices, skip first and chosen by default — a new card beside his
 * own is never written unasked, and a link is never made unasked (R-a, D-311).
 */
function TwinChoice({ row, twin, choice, onChoose, children }: {
  row: SyncRow
  twin: HandWrittenTwin
  choice: SyncChoice
  onChoose: (ticket: string, choice: SyncChoice) => void
  children: ReactNode
}) {
  const words = useWords(DAY_SYNC_WORDS)
  const hashtag = getCardKind(row.kind).hashtag
  const labels: Record<SyncChoice, ReactNode> = {
    skip: words.choice.skip,
    write: words.choice.write,
    link: words.choice.link(hashtag, clockTime(twin.occurred_at)),
  }
  return (
    <fieldset className={styles.choices}>
      <legend className={styles.pick}>{children}</legend>
      {(['skip', 'write', 'link'] as const).map((value) => (
        <label key={value} className={styles.choice}>
          <input
            type="radio"
            name={`sync-${row.ticket}`}
            value={value}
            checked={choice === value}
            onChange={() => { onChoose(row.ticket, value) }}
          />
          {labels[value]}
        </label>
      ))}
    </fieldset>
  )
}

/**
 * **"Taken from your #plan of 15:21"** — his own plan, offered for a deal no ticket links to one (D-326). Never ticked
 * by default, and off while the row itself is skipped: a plan link needs a card to land on.
 */
function PlanTwin({ row, twin, checked, disabled, onPlan }: {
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

/** The lines under a row: why it is not ticked, and what a link would fill and keep. */
function RowNotes({ row, currency }: { row: SyncRow; currency: string }) {
  const words = useWords(DAY_SYNC_WORDS)
  const hashtag = getCardKind(row.kind).hashtag
  const named = (columns: readonly (keyof typeof words.column)[]) => columns.map((column) => words.column[column]).join(', ')
  const kept = (row.link?.keeps ?? []).map(({ column, typed }) =>
    typeof typed === 'number' && column !== 'mt5_ticket' ? `${words.column[column]} ${formatMinor(typed)} ${currency}` : words.column[column],
  )
  return (
    <>
      {row.twin !== null && <p className={styles.note}>{words.twin(hashtag, clockTime(row.twin.occurred_at))}</p>}
      {row.link !== null && row.link.fills.length > 0 && <p className={styles.note}>{words.fills(named(row.link.fills))}</p>}
      {kept.length > 0 && <p className={styles.note}>{words.keeps(kept.join(', '))}</p>}
      {row.deleted !== null && (
        <p className={styles.note} data-sync-deleted>
          {words.deleted(hashtag, `${row.deleted.deleted_at.slice(0, 10)} ${clockTime(row.deleted.deleted_at)}`)}
        </p>
      )}
    </>
  )
}
