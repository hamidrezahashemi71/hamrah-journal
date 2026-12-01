import { splitBody } from '../../../../../shared/ai/scenario.ts'
import { CardShell } from '../../../../design/index.ts'
import { metaWithAuthor } from '../../author/AuthorBadge.tsx'
import { CopiedFrom } from '../../copy/CopiedFrom.tsx'
import { FirstLine, type CardSummaryProps } from '../../fold/CardSummary.tsx'
import { clockTime } from '../../time.ts'
import type { CardViewProps } from '../types.ts'
import styles from '../shared.module.css'
import { ScenarioRows } from './scenario/ScenarioRows.tsx'
import { MarkedText } from '../../../text-marks/MarkedText.tsx'

/**
 * Chart reading. The timeframe is the one piece of metadata worth the space in the header — and, on a reading an AI
 * wrote, the badge that says so (UX-4), which the folded row therefore shows too. Under a saved answer of Claude's,
 * «ساخت #plan» (PLAN-3): the list builds it from the day read's offers; this view only places it — and under a scenario
 * he wrote himself too (UX-7 item 8), which it draws as rows.
 */
export function AnalysisView({ card, chip, actions, dateNote, media, fold, marks, draw }: CardViewProps) {
  const { text: prose, scenario } = splitBody(card.body)
  // The symbol it reads (BRK-1, D-871) beside its timeframe, when the journal knows it.
  const reads = [card.analysis_symbol, card.timeframe].filter((part) => part !== null).join(' · ')
  return (
    <CardShell
      kind={chip}
      time={clockTime(card.occurred_at)}
      dateTime={card.occurred_at}
      actions={actions}
      dateNote={dateNote}
      media={media}
      fold={fold}
      marks={marks}
      meta={metaWithAuthor(card, reads === '' ? null : reads)}
    >
      {prose !== '' && (
        <p className={styles.body} dir="auto" data-prose>
          <MarkedText text={prose} marks={card.body.startsWith(prose) ? card.body_marks : null} />
        </p>
      )}
      {/* His own scenario (UX-7 item 8, D-844), as rows — the block in the body is the parser's, never shown. */}
      {scenario !== null && <ScenarioRows scenario={scenario} />}
      {card.copied_from_account !== null && <CopiedFrom card={card} />}
      {/* «ساخت #plan» on a saved answer (PLAN-3, D-839): a whole plan from its scenario or a zone, one press. */}
      {draw}
    </CardShell>
  )
}

/** The folded row's line: his first line of words — never the scenario block under them (UX-7 item 8). */
export function AnalysisLine({ card, layout }: CardSummaryProps) {
  return <FirstLine card={{ ...card, body: splitBody(card.body).text }} layout={layout} />
}
