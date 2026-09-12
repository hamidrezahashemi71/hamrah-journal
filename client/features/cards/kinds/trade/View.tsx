import { CardShell } from '../../../../design/index.ts'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/** The entry itself. Same shape as an Analysis — what it earned is a Result, not a Trade. */
export function TradeView({ card, definition, actions, dateNote, media }: CardViewProps) {
  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      media={media}
      meta={card.timeframe ?? undefined}
    >
      {card.body !== '' && (
        <p className={styles.body} dir="auto">
          {card.body}
        </p>
      )}
    </CardShell>
  )
}
