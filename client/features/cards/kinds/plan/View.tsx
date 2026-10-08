import { CardShell } from '../../../../design/index.ts'
import { CopyFigure } from '../../risk/CopyFigure.tsx'
import { BreakEvenPart, PositionSummary } from '../../risk/PositionSummary.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/**
 * The commitment, before the fact. What he intended — never what happened; that is a Trade.
 *
 * The position line comes **first**, above the words, and that ordering is the point of the card:
 * a plan is read to answer "what was I going to do, and at what size?", and the prose is the
 * reasoning behind it. On a Trade the same component sits in the same place, so the two can be
 * compared by eye down a day.
 */
export function PlanView({ card, definition, actions, dateNote, media, fold, instruments, currency, closure }: CardViewProps) {
  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      meta={card.timeframe ?? undefined}
    >
      <PositionSummary
        card={card}
        instruments={instruments}
        currency={currency}
        rrCompanion={(rr) => <BreakEvenPart rrHundredths={rr} />}
        // Into MetaTrader's ticket (14b, D-207). `TradeView` passes the same slot since 14e (D-217).
        copy={(field, instrument) => <CopyFigure field={field} card={card} instrument={instrument} />}
      />
      {closure}
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          {card.body}
        </p>
      )}
    </CardShell>
  )
}
