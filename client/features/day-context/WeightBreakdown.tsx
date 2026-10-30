import { weightedRiskBp, type SizeWeight } from '../../../shared/day-context/weights.ts'
import { formatScaled } from '../../../shared/price.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { WeightInputs } from './weightInputs.ts'
import { NEWS_DAY_WORDS } from '../news-day/locale/index.ts'
import { DAY_CONTEXT_WORDS } from './locale/index.ts'
import styles from './WeightBreakdown.module.css'

/** A weight as it was applied: two decimals when it is whole hundredths (0.50), four when it is not (0.1875) — never rounded on screen. */
export const weightText = (bp: number): string => (bp % 100 === 0 ? formatScaled(Math.floor(bp / 100), 100) : formatScaled(bp, 10_000))

/**
 * **w, every term of it** (CTX-1 item 3; the grade since PLAN-3, D-837): «ریسک پایه 1.00%» · the grade and its weight ·
 * the news, said · w_dd · w · «ریسک وزنی 0.50%». One readout for the calculator and the sizing panel, so the two can
 * never explain a size differently. Writes nothing. The news is no factor of its own any more — it acts through the
 * grade, and its row says what it is. An unset context is said here, as the day's level-1 reminder.
 */
export function WeightBreakdown({ weight, inputs, baseRiskBp }: { weight: SizeWeight | null; inputs: WeightInputs; baseRiskBp: number | null }) {
  const words = useWords(DAY_CONTEXT_WORDS).weight
  const newsWords = useWords(NEWS_DAY_WORDS)
  if (inputs.state === 'none') return null
  if (inputs.state === 'failed') return <p className={styles.failed} role="alert" data-weight-breakdown="failed">{words.unknownWeights}</p>
  if (weight === null) return <p className={styles.muted} data-weight-breakdown="loading">…</p>

  // Outside the ±30-minute window on a day with a release still ahead, the row says when (WRAP-2 item 2d) — so the
  // weight dropping later is no surprise. Only beside a 1.00 the guard measured: an unknown weight stays unknown.
  const later = inputs.state === 'ready' && weight.news.state === 'none' ? inputs.newsLater : null
  const news = later !== null ? newsWords.later(later) : weight.news.state === 'none' ? words.newsNone : weight.news.state === 'unknown' ? words.newsUnknown : words.newsEvent(weight.news.currencies.join(', '))
  const drawdown = { off: words.drawdownOff, on: words.drawdownOn, inside: words.drawdownInside, unknown: words.drawdownUnknown }[weight.drawdown.state]
  const grade = `${weight.grade ?? words.gradeNone} · ${words.alignment[weight.alignment]}`
  const rows: readonly (readonly [string, string, string | null, string])[] = [
    ['grade', words.grade, weightText(weight.grade_bp), grade],
    ['news', words.news, null, news],
    ['dd', words.drawdown, weightText(weight.drawdown.bp), drawdown],
  ]
  return (
    <div className={styles.breakdown} data-weight-breakdown={weight.applied_bp}>
      {baseRiskBp !== null && (
        <span className={styles.risk}>{words.baseRisk} <span className="tabular" dir="ltr">{formatScaled(baseRiskBp, 100)}%</span></span>
      )}
      <ul className={styles.factors}>
        {rows.map(([key, label, value, why]) => (
          <li key={key} data-weight-factor={key}>
            {label}{value !== null && <> <span className="tabular" dir="ltr">×{value}</span></>} <span className={styles.muted}>{why}</span>
          </li>
        ))}
      </ul>
      <span className={styles.total}>
        {words.total} <span dir="ltr" className="tabular" data-weight-total>{weightText(weight.applied_bp)}</span>
        {baseRiskBp !== null && (
          <> · {words.weightedRisk} <span className="tabular" dir="ltr" data-weighted-risk>{formatScaled(weightedRiskBp(baseRiskBp, weight.applied_bp), 100)}%</span></>
        )}
      </span>
      {weight.alignment === 'UNSET' && <span className={styles.reminder} data-context-reminder>{words.unsetReminder}</span>}
    </div>
  )
}
