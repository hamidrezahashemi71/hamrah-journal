import type { ReactNode } from 'react'

import { VALUE_LABELS } from '../../../../shared/card-revisions/labels.ts'
import type { StoredDayFacts } from '../../../../shared/schemas/day-review.ts'
import { nowIsoWithOffset } from '../../../../shared/time.ts'
import { useLanguage, useWords } from '../../../app/locale/useWords.ts'
import { clockTime } from '../../cards/time.ts'
import { DAY_END_WORDS } from '../../day-end/locale/index.ts'
import { DAY_REVIEW_WORDS } from '../locale/index.ts'
import styles from '../DayReview.module.css'
import { REVIEW_CLOSE_WORDS } from './locale/index.ts'

/**
 * **How the day closed, in the review** (GREEN-3, D-688): the missed setups and what they would have done, the exits
 * by why they were closed with the brief's two sums, and how he ended the day. v9 froze all three; an older snapshot
 * has none of them, and draws no row. Counts beside their `n`, never a rate (scope-warden).
 */
export function ReviewClose({ facts }: { facts: StoredDayFacts }) {
  const words = useWords(REVIEW_CLOSE_WORDS)
  const of = useWords(DAY_REVIEW_WORDS).facts.of
  const ends = useWords(DAY_END_WORDS)
  const language = useLanguage()
  if (!('missed' in facts)) return null
  const { missed, exits, day_end: end } = facts
  const parts = [
    ...(missed.target_n === 0 ? [] : [words.missedPart.target(missed.target_n)]),
    ...(missed.stop_n === 0 ? [] : [words.missedPart.stop(missed.stop_n)]),
    ...(missed.neither_n === 0 ? [] : [words.missedPart.neither(missed.neither_n)]),
    ...(missed.ambiguous_n === 0 ? [] : [words.missedPart.ambiguous(missed.ambiguous_n)]),
    ...(missed.unread_n === 0 ? [] : [words.missedPart.unread(missed.unread_n)]),
  ]
  const reasons = exits.by_reason.map((row) => `${VALUE_LABELS.exit_why?.[row.reason]?.[language] ?? row.reason} ×${String(row.n)}`)
  return (
    <>
      {missed.n > 0 && <Row label={words.missed} name="missed">{words.missedLine(missed.n, parts)}</Row>}
      {exits.n > 0 && (
        <Row label={words.exits} name="exits">
          {reasons.join(' · ')}{reasons.length > 0 && ' · '}
          {words.byRule}{of(exits.by_rule_n, exits.n)}{' · '}{words.emotional}{of(exits.emotional_n, exits.n)}
        </Row>
      )}
      <Row label={words.dayEnd} name="day-end">
        {end === null ? ends.notEnded : ends.review(ends.reasons[end.ended_by], clockTime(nowIsoWithOffset(new Date(end.at))))}
        {end?.note != null && <>{' — '}<bdi dir="auto">{end.note}</bdi></>}
      </Row>
    </>
  )
}

function Row({ label, name, children }: { label: ReactNode; name: string; children: ReactNode }) {
  return (
    <div className={styles.fact} data-review-fact={name}>
      <dt>{label}</dt>
      <dd className="tabular">{children}</dd>
    </div>
  )
}
