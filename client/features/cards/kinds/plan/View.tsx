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
export function PlanView({ card, definition, actions, dateNote, media, fold, instruments, currency }: CardViewProps) {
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
        // The plan is the one that gets typed into MetaTrader next, so only the plan can be copied (14b, D-207).
        copy={(field, instrument) => <CopyFigure field={field} card={card} instrument={instrument} />}
      />
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          {card.body}
        </p>
      )}
    </CardShell>
  )
}
