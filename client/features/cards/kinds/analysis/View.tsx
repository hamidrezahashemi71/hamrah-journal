import { CardShell } from '../../../../design/index.ts'
import { metaWithAuthor } from '../../author/AuthorBadge.tsx'
import { CopiedFrom } from '../../copy/CopiedFrom.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'

/**
 * Chart reading. The timeframe is the one piece of metadata worth the space in the header — and, on a reading an AI
 * wrote, the badge that says so (UX-4), which the folded row therefore shows too. Under a saved answer of Claude's,
 * «ساخت #plan» (PLAN-3): the list builds it from the day read's offers; this view only places it.
 */
export function AnalysisView({ card, definition, actions, dateNote, media, fold, marks, draw }: CardViewProps) {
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
      meta={metaWithAuthor(card, card.timeframe)}
    >
      {card.body !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          {card.body}
        </p>
      )}
      {card.copied_from_account !== null && <CopiedFrom card={card} />}
      {/* «ساخت #plan» on a saved answer (PLAN-3, D-839): a whole plan from its scenario or a zone, one press. */}
      {draw}
    </CardShell>
  )
}
