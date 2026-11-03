import { CardShell } from '../../../../design/index.ts'
import { metaWithAuthor } from '../../author/AuthorBadge.tsx'
import { CopiedFrom } from '../../copy/CopiedFrom.tsx'
import { ReminderBell } from '../../../reminders/ReminderBell.tsx'
import { useReminders } from '../../../reminders/RemindersProvider.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'
import { MarkedText } from '../../../text-marks/MarkedText.tsx'

/**
 * Anything else worth keeping. No chart, no money — the header holds only the badge of a note an AI wrote (UX-4), and,
 * since FIELD-1C, the bell of its reminder: when it rings next.
 */
export function NoteView({ card, definition, actions, dateNote, media, fold, marks }: CardViewProps) {
  const reminded = useReminders().ofCard(card.id) !== null
  const author = metaWithAuthor(card, null)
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
      meta={reminded ? <>{author}{author !== undefined && ' '}<ReminderBell cardId={card.id} /></> : author}
    >
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          <MarkedText text={card.body} marks={card.body_marks} />
        </p>
      )}
      {card.copied_from_account !== null && <CopiedFrom card={card} />}
    </CardShell>
  )
}
