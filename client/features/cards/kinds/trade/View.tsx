import { CardShell } from '../../../../design/index.ts'
import { CopyFigure } from '../../risk/CopyFigure.tsx'
import { PositionSummary } from '../../risk/PositionSummary.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/**
 * The entry itself. What it earned is a Result, not a Trade.
 *
 * The position line reads identically to a Plan's, in the same place, and that is deliberate:
 * Part 2 §10 gives the two kinds the same columns so that *"did I do what I said I would?"* can be
 * answered — and the first way it gets answered is by his eye, running down a day and comparing
 * the two lines. The comparison as a computed statistic is a later phase with its own trigger.
 */
export function TradeView({ card, definition, actions, dateNote, media, fold, instruments, currency }: CardViewProps) {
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
        // The same four figures as a plan's, copied the same way (14e, D-217): the columns are identical by
        // construction, and he copies a trade's too. 14b's plan-only restriction was an unevidenced guess.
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
