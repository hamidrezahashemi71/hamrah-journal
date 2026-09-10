import { CardShell } from '../../../../design/index.ts'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/** Anything else worth keeping. No chart, no money, so neither slot is filled. */
export function NoteView({ card, definition }: CardViewProps) {
  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
    >
      {card.body !== '' && (
        <p className={styles.body} dir="auto">
          {card.body}
        </p>
      )}
    </CardShell>
  )
}
