import type { TipFact } from '../../../shared/schemas/tips-fact.ts'
import type { TipCounts } from '../../../shared/tips/wire.ts'
import { TIP_REASON_LABELS } from '../../../shared/tips/reasons.ts'
import { useResource } from '../../app/useResource.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { reviewLook } from './api.ts'
import { TIPS_WORDS } from './locale/index.ts'
import { TipCard } from './TipCard.tsx'
import styles from './Tips.module.css'

/**
 * **The day review's two parts of the tips** (MENTOR-1B, spec §5). `ReviewTipSlot`: a reviewed day's own look —
 * GREEN_DAY_CLOSE asked of its frozen facts — and that slot's tip, compact, under the answers. `ReviewTipLines`: the
 * frozen «نکته‌های امروز», as the snapshot holds them — the time shown, his lesson, its mentor, why, and his answer.
 */
export function ReviewTipSlot({ accountId, day }: { accountId: string; day: string }) {
  const read = useResource((signal) => reviewLook(accountId, day, signal), [accountId, day], { refetch: 'on-day-change' })
  const tips = (read.data?.tips ?? []).filter((tip) => tip.slot === 'DAY_REVIEW')
  if (tips.length === 0) return null
  return (
    <div className={styles.slot} data-tip-slot="DAY_REVIEW">
      {tips.map((tip) => <TipCard key={tip.impression_id} tip={tip} variant="compact" />)}
    </div>
  )
}

export function ReviewTipLines({ tips }: { tips: readonly TipFact[] }) {
  const words = useWords(TIPS_WORDS).review
  const language = useLanguage()
  if (tips.length === 0) return <>{words.none}</>
  return (
    <ol className={styles.liked} data-review-tips>
      {tips.map((tip) => (
        <li key={tip.shown_at + tip.reason} className={styles.likedRow}>
          <span className="tabular" dir="ltr">{tip.shown_at.slice(11, 16)}</span>{' '}
          <span dir="auto">{tip.text_fa}</span>{' '}
          <bdi className={styles.note} dir="auto">— {tip.mentor} · {TIP_REASON_LABELS[tip.reason][language]} · {tip.response === null ? words.answers.none : words.answers[tip.response]}</bdi>
        </li>
      ))}
    </ol>
  )
}

/**
 * **«درس‌ها»'s line of the week, and the wait for T2** (the owner's rulings R3 and R2): descriptive counts of what was
 * shown this week and how he answered — no rate, no ranking (SPEC §2) — and, while no tip was ever shown and T2 is not
 * active, the one line that says why the journal is silent.
 */
export function TipCountsLine({ counts }: { counts: TipCounts | null }) {
  const words = useWords(TIPS_WORDS).lessons
  if (counts === null) return null
  return (
    <div className={styles.slot} data-tip-counts>
      {counts.waiting_for_first && <p className={styles.note} data-tips-waiting>{words.waiting}</p>}
      <p className={`${styles.note} tabular`} data-tips-week>{words.week(counts.week.shown, counts.week.useful, counts.week.not_now)}</p>
    </div>
  )
}
