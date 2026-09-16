import { CardShell } from '../../../../design/index.ts'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/** Chart reading. The timeframe is the one piece of metadata worth the space in the header. */
export function AnalysisView({ card, definition, actions, dateNote, media, fold }: CardViewProps) {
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
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          {card.body}
        </p>
      )}
    </CardShell>
  )
}
