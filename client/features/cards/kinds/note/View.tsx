import { CardShell } from '../../../../design/index.ts'
import { metaWithAuthor } from '../../author/AuthorBadge.tsx'
import { CopiedFrom } from '../../copy/CopiedFrom.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/** Anything else worth keeping. No chart, no money — the header holds only the badge of a note an AI wrote (UX-4). */
export function NoteView({ card, definition, actions, dateNote, media, fold }: CardViewProps) {
  return (
    <CardShell
      kind={definition}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      meta={metaWithAuthor(card, null)}
    >
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          {card.body}
        </p>
      )}
      {card.copied_from_account !== null && <CopiedFrom card={card} />}
    </CardShell>
  )
}
