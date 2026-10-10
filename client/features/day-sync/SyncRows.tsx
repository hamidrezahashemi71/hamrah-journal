import type { ReactNode } from 'react'

import { getCardKind, kindFilledFrom } from '../../../shared/card-kinds/index.ts'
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
import { ClockAssumedNote, RowNotes, settledHashtag } from './SyncRowNotes.tsx'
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
  over,
  picks,
  onChoose,
  withPlan,
  onPlan,
  closeAll,
  onCloseAll,
  currency,
}: {
  proposal: Proposal
  /** The tab alone, or every day since the account opened — then each row names the day it is written on (23B-2). */
  over: 'day' | 'every-day'
  picks: Picks
  onChoose: (ticket: string, choice: SyncChoice) => void
  withPlan: ReadonlySet<string>
  onPlan: (ticket: string, on: boolean) => void
  /** The group tick for the plans the broker's order state closes (23B-5). */
  closeAll: boolean
  onCloseAll: (on: boolean) => void
  currency: string
}) {
  const words = useWords(DAY_SYNC_WORDS)
  const fill = useWords(FILL_WORDS)
  const risk = useWords(RISK_WORDS)
  const broker = useWords(BROKER_FACTS_WORDS)
  const closingHashtag = kindFilledFrom('DEAL', 'closing')?.hashtag ?? ''
  /** The kind a closure closes — the plan an `ORDER:` is filled into — asked of the registry, never named (rule 7). */
  const closedHashtag = kindFilledFrom('ORDER', 'opening')?.hashtag ?? ''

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
        // In the sync only a reversal reaches this: a closing deal is a `#result` row since 23B-1d.
        return words.notClosing(ticket, closingHashtag)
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

  /**
   * A row's figures, each drawn only when the row carries it — a `#result` has no side, volume or price, and its
   * net is drawn instead. Read off the columns, never off the kind (rule 7).
   */
  const figures = (row: SyncRow) => {
    const { columns } = row
    const cost = columns.commission_minor === undefined || columns.commission_minor === null
      ? null
      : `${formatMinor(columns.commission_minor)} ${currency}`
    const net = columns.profit_minor == null || columns.loss_minor == null ? null : columns.profit_minor - columns.loss_minor
    return (
      <span className={styles.figures}>
        {over === 'every-day' && <><bdi dir="ltr" data-sync-day>{row.day}</bdi>{' '}</>}
        <bdi dir="ltr">{clockTimeSeconds(columns.occurred_at)}</bdi>{' '}
        <span className={styles.broker}>{broker.brokerClock} <bdi dir="ltr">{clockTimeSeconds(row.broker_time)}</bdi></span>{' '}
        <bdi dir="ltr">{row.symbol}</bdi>
        {columns.direction != null && <> {columns.direction === 'LONG' ? risk.fields.long : risk.fields.short}</>}
        {columns.volume_lots_hundredths != null && <> <bdi dir="ltr">{formatLots(columns.volume_lots_hundredths)}</bdi></>}
        {columns.entry_price_scaled != null && <> <bdi dir="ltr">{formatScaled(columns.entry_price_scaled, row.scale)}</bdi></>}
        {net !== null && <> · <span data-sync-net>{words.net(`${formatMinor(net)} ${currency}`)}</span></>}
        {columns.amount_minor != null && <> · <bdi dir="ltr" data-sync-amount>{`${columns.amount_minor > 0 ? '+' : ''}${formatMinor(columns.amount_minor)} ${currency}`}</bdi></>}
        {cost !== null && <> · <bdi dir="ltr">{cost}</bdi></>}
        {row.plan !== null && <> · {words.fromPlan}</>}
        {row.settles !== null && 'row_ticket' in row.settles && <> · {words.fromTrade}</>}
        {row.settles !== null && 'card_id' in row.settles && (
          <> · {words.fromTypedTrade(settledHashtag(row), clockTime(row.settles.occurred_at))}</>
        )}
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
        <p className={styles.muted} role="status">{over === 'day' ? words.nothingToWrite : words.missingNothing}</p>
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
              <RowNotes row={row} currency={currency} clockFrom={proposal.clock_from} />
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
      {proposal.closures.length > 0 && (
        <div data-sync-closures>
          <label className={styles.pick}>
            <input type="checkbox" checked={closeAll} onChange={(event) => { onCloseAll(event.target.checked) }} />
            {words.closeAll(proposal.closures.length)}
          </label>
          <ul className={styles.rows}>
            {proposal.closures.map((row) => (
              <li className={styles.row} key={row.ticket} data-sync-closure={row.ticket}>
                {words.closureLine(closedHashtag, clockTime(row.plan.occurred_at), ticketNumber(row.ticket), words.ended[row.state], clockTimeSeconds(row.broker_time))}
                {row.clock_assumed && <ClockAssumedNote from={proposal.clock_from} />}
              </li>
            ))}
          </ul>
        </div>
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
  // A `#result`'s twin only unticks it: there is nothing to link (D-310), so no such choice is offered.
  const offered: readonly SyncChoice[] = row.link === null ? ['skip', 'write'] : ['skip', 'write', 'link']
  return (
    <fieldset className={styles.choices}>
      <legend className={styles.pick}>{children}</legend>
      {offered.map((value) => (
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
