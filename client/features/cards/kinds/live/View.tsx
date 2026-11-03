import { CardShell } from '../../../../design/index.ts'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'
import { MarkedText } from '../../../text-marks/MarkedText.tsx'

/**
 * **A moment of an open trade** (`#live`, LIVE-1) — made by the journal when he edited the trade by hand, drawn under it.
 * The header holds «پیش‌نویس» until he touches it (P5); the body is the text he added, then what the save changed and
 * pasted (`event`, the list's), then his own screenshots on it, as on every kind (D-360).
 */
export function LiveView({ card, definition, actions, dateNote, media, fold, marks, event, draft }: CardViewProps) {
  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      marks={marks}
      meta={draft}
    >
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          <MarkedText text={card.body} marks={card.body_marks} />
        </p>
      )}
      {event}
    </CardShell>
  )
}
