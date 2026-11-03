import type { ReactNode } from 'react'

import { bpText } from '../../../shared/live-guard/prop.ts'
import type { AnalysisSource, StoredDayFacts } from '../../../shared/schemas/day-review.ts'
import { ltr } from '../../app/locale/isolate.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Money } from '../../design/index.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { formatRr } from '../cards/risk/format.ts'
import { clockTimeSeconds } from '../cards/time.ts'
import { clockOf, historyLine } from '../day-context/history.ts'
import { DAY_CONTEXT_WORDS } from '../day-context/locale/index.ts'
import { DAY_MOOD_WORDS } from '../day-mood/locale/index.ts'
import { SURVIVE_WORDS } from '../survive/locale/index.ts'
import { WAIT_WORDS } from '../wait/locale/index.ts'
import { ReviewClose } from './close/ReviewClose.tsx'
import { DAY_REVIEW_WORDS } from './locale/index.ts'
import styles from './DayReview.module.css'
import { TIPS_WORDS } from '../tips/locale/index.ts'
import { ReviewTipLines } from '../tips/ReviewTips.tsx'

/**
 * **The day's computed facts, to scan** (DAY-REVIEW-1, D-541) — the same block for the preview he reads before saving
 * and the frozen snapshot of a saved review. It prints what it is handed and computes nothing: every figure was
 * worked out by `dayFacts` on the server, once.
 *
 * - **Counts beside the `n` they are out of**, never a rate: one day is not a pattern.
 * - **A figure that was not logged reads «ثبت نشده»** (§59 question 6) — never a zero, never a dash that could be read as one.
 * - Colour is profit's and loss's alone (D-031): the net takes it, nothing else here does.
 */
export function ReviewFacts({ facts, currency }: { facts: StoredDayFacts; currency: string }) {
  const words = useWords(DAY_REVIEW_WORDS).facts
  const tags = useWords(REVIEW_WORDS)
  const contexts = useWords(DAY_CONTEXT_WORDS).context
  const moods = useWords(DAY_MOOD_WORDS).names
  const survive = useWords(SURVIVE_WORDS).review
  const waiting = useWords(WAIT_WORDS).review
  const tipWords = useWords(TIPS_WORDS).review
  const { trades, process, risk, plans, time } = facts
  const money = (minor: number | null): ReactNode => (minor === null ? words.notMeasured : <Money minor={minor} currency={currency} />)
  const of = (count: number): ReactNode => words.of(count, process.n)

  return (
    <dl className={styles.facts} data-review-facts>
      <Row label={words.trades}>{words.tradesLine(trades.n, trades.closed_n)}</Row>
      {/* v2 (CTX-1) froze the day's context with every change, and every version since; a v1 snapshot predates it. */}
      {facts.facts_version !== 1 && (
        <Row label={words.context} name="context">{facts.context.changes.length === 0 ? words.contextUnset : historyLine(facts.context.changes, contexts)}</Row>
      )}
      {/* v5 (FIELD-1F) froze the day's moods: «حال و هوا: آرام/متمرکز 08:35 ← عجول 12:42» — read-only, no question of its own. */}
      {'mood' in facts && (
        <Row label={words.mood} name="mood">
          {facts.mood.changes.length === 0 ? words.moodUnset : facts.mood.changes.map((change) => `${moods[change.mood]} ${clockOf(change.at)}`).join(words.moodArrow)}
        </Row>
      )}
      {/* v3 (WRAP-2) froze the day's news, and every version since: «روز خبر: CPI 16:00», his time. Unknown is said so. */}
      {'news' in facts && (
        <Row label={words.news} name="news">
          {facts.news.state === 'unknown'
            ? words.newsUnknown
            : facts.news.events.length === 0
              ? words.newsNone
              : ltr(facts.news.events.map((event) => `${event.name} ${event.at.slice(11, 16)}`).join(' · '))}
        </Row>
      )}
      {trades.net_minor !== null && (
        <Row label={words.net}>
          <Money minor={Math.abs(trades.net_minor)} currency={currency} signed={trades.net_minor !== 0} tone={trades.net_minor < 0 ? 'loss' : trades.net_minor > 0 ? 'profit' : 'plain'} />
          {' · '}
          {trades.r_sum_hundredths === null ? words.noR : words.sumR(signedR(trades.r_sum_hundredths), trades.r_n)}
        </Row>
      )}

      {process.n > 0 && (
        <>
          <Row label={words.setupNamed}>{of(process.setup_named_n)}</Row>
          <Row label={words.checklist}>
            {words.complete} {of(process.checklist.complete)} · {words.incomplete} {of(process.checklist.incomplete)} · {words.unanswered} {of(process.checklist.unanswered)}
          </Row>
          <Row label={words.followedPlan}>
            {tags.answer.YES} {of(process.adherence.yes)} · {tags.answer.PARTLY} {of(process.adherence.partly)} · {tags.answer.NO} {of(process.adherence.no)} · {words.unanswered} {of(process.adherence.unanswered)}
          </Row>
          <Row label={words.mistakes}>
            {process.mistakes.length === 0
              ? words.noMistakes
              : process.mistakes.map((one, index) => <span key={one.tag}>{index > 0 && ' · '}{tags.mistake[one.tag]} {ltr(`×${String(one.n)}`)}</span>)}
          </Row>
          <Row label={words.withoutReason}>{of(process.without_reason_n)}</Row>
        </>
      )}

      <Row label={words.profitLock}>
        {risk.profit_lock === null
          ? words.notMeasured
          : words.lockReached(money(risk.profit_lock.trigger_day_pnl_minor), money(risk.profit_lock.peak_day_pnl_minor), money(risk.profit_lock.last_day_pnl_minor))}
      </Row>
      <Row label={words.alerts}>
        {risk.alerts.length === 0
          ? words.noAlerts
          : risk.alerts.map((alert, index) => (
              <span key={`${alert.rule}/${String(alert.level)}`}>
                {index > 0 && ' · '}
                {ltr(alert.n === 1 ? `${alert.rule} ${clockTimeSeconds(alert.first_broker_time)}` : `${alert.rule} ×${String(alert.n)} ${clockTimeSeconds(alert.first_broker_time)}–${clockTimeSeconds(alert.last_broker_time)}`)}
              </span>
            ))}
      </Row>
      <Row label={words.budget}>{money(risk.daily_budget_minor)}</Row>
      <Row label={words.budgetUsed}>{money(risk.budget_used_max_minor)}</Row>
      <Row label={words.openRisk}>{money(risk.open_risk_max_minor)}</Row>
      {/* v6 (PROP-1) froze the prop limits in force that day; a day with neither, and an older snapshot, has no row. */}
      {'prop' in facts && (facts.prop.open_risk_max_bp !== null || facts.prop.floating_loss_max_bp !== null) && (
        <Row label={words.prop} name="prop">
          {[
            ...(facts.prop.open_risk_max_bp === null ? [] : [words.propOpenRisk(bpText(facts.prop.open_risk_max_bp), money(facts.prop.open_risk_peak_minor))]),
            ...(facts.prop.floating_loss_max_bp === null ? [] : [words.propFloating(bpText(facts.prop.floating_loss_max_bp), money(facts.prop.floating_loss_peak_minor))]),
            ...(facts.prop.basis === null ? [] : [words.propBasis[facts.prop.basis]]),
          ].map((part, index) => <span key={index}>{index > 0 && ' · '}{part}</span>)}
        </Row>
      )}

      {/* v8 (PROP-2) froze the firm's own ceilings in force that day; a day with neither, and an older snapshot, has no row. */}
      {'ceiling' in facts && (facts.ceiling.daily_dd_max_bp !== null || facts.ceiling.total_dd_max_bp !== null) && (
        <Row label={words.ceiling} name="ceiling">
          {[
            ...(facts.ceiling.daily_dd_max_bp === null ? [] : [words.ceilingDaily(bpText(facts.ceiling.daily_dd_max_bp), money(facts.ceiling.daily_peak_minor))]),
            ...(facts.ceiling.total_dd_max_bp === null ? [] : [words.ceilingTotal(bpText(facts.ceiling.total_dd_max_bp), money(facts.ceiling.total_peak_minor))]),
            ...(facts.ceiling.breach === null ? [] : [words.ceilingBreach[facts.ceiling.breach]]),
          ].map((part, index) => <span key={index}>{index > 0 && ' · '}{part}</span>)}
        </Row>
      )}

      {/* v7 (GREEN-1) froze what stood behind the day's entries; an older snapshot, and a day with no trade, has no row. */}
      {'entry' in facts && facts.entry.n > 0 && (
        <Row label={words.entry} name="entry">
          {facts.entry.plan_age_median_min === null ? words.entryNoPlan : words.entryMedian(facts.entry.plan_age_median_min, facts.entry.plan_age_n)}
          {' · '}{words.entryFast}{words.of(facts.entry.fast_or_no_plan_n, facts.entry.n)}
          {' · '}{words.entryAfterLoss}{words.of(facts.entry.after_loss_15_n, facts.entry.n)}
          {facts.entry.first_entry_mood !== null && <>{' · '}{words.entryMood}{moods[facts.entry.first_entry_mood]}</>}
        </Row>
      )}

      {/* v10 (EXEC-1): where the entries came from — «ورود از پلن: 2 از 2 · دستی: 0» — and what the next morning swept. */}
      {'entries' in facts && facts.entry.n > 0 && (
        <Row label={words.entries} name="entries">{words.entriesLine(facts.entries.plan_n, facts.entry.n, facts.entries.manual_n)}</Row>
      )}
      {'sweep' in facts && facts.sweep.withdrawn_n + facts.sweep.missed_n > 0 && (
        <Row label={words.sweep} name="sweep">{words.sweepLine(facts.sweep.withdrawn_n, facts.sweep.missed_n)}</Row>
      )}
      {/* v11 (SURVIVE-1): «فردا» at the day's entries as the guard froze it, and «قوانین» as Settings stood at the review. */}
      {'survive' in facts && facts.survive.entries.n > 0 && (
        <Row label={survive.tomorrow} name="survive">
          {survive.tomorrowLine(String(facts.survive.entries.yes_n), String(facts.survive.entries.at_risk_n), String(facts.survive.entries.no_n),
            String(facts.survive.entries.unknown_n), String(facts.survive.entries.unrecorded_n))}
        </Row>
      )}
      {/* WAIT-1 (D-790): only a day he used the list — no «0» to read as a score. */}
      {'waiting' in facts && facts.waiting !== null && facts.waiting.done_n > 0 && (
        <Row label={waiting.label} name="waiting">{waiting.line(facts.waiting.done_n, facts.waiting.minutes)}</Row>
      )}
      {/* v13 (MENTOR-1B): «نکته‌های امروز» as frozen — none said as none; a snapshot that did not read them says nothing. */}
      {'tips' in facts && facts.tips !== null && <Row label={tipWords.title} name="tips"><ReviewTipLines tips={facts.tips} /></Row>}
      {'survive' in facts && (
        <Row label={survive.rules} name="rules">
          {facts.survive.rule_findings === null ? survive.rulesUnread : facts.survive.rule_findings.length === 0 ? survive.rulesClean : survive.rulesOpen(String(facts.survive.rule_findings.length))}
        </Row>
      )}

      {plans.n > 0 && <Row label={words.plans}>{words.plansLine(plans.n, plans.filled_n, plans.not_taken_n, plans.closed_n, plans.open_n)}</Row>}
      {plans.by_source.map((row) => (
        <Row key={sourceKey(row.source)} label={<>{words.accuracy} — {sourceName(row.source, words.source)}</>}>
          {words.accuracyLine(row.plans_n, row.filled_n, row.target_n, row.stop_n, row.undecided_n)}
        </Row>
      ))}

      {/* v9 (GREEN-3) froze the missed setups, the exits by why, and how the day ended; an older snapshot has no rows. */}
      <ReviewClose facts={facts} />

      {trades.n > 0 && <Row label={words.time}>{time.window === null ? words.noHours : words.timeLine(time.inside_n, time.outside_n)}</Row>}
    </dl>
  )
}

function Row({ label, name, children }: { label: ReactNode; name?: string; children: ReactNode }) {
  return (
    <div className={styles.fact} data-review-fact={name}>
      <dt>{label}</dt>
      <dd className="tabular">{children}</dd>
    </div>
  )
}

/** `+2.00` / `−1.00` / `0.00` — the sign written out, with the real minus the cards use. */
function signedR(hundredths: number): string {
  const text = formatRr(Math.abs(hundredths))
  return hundredths < 0 ? `−${text}` : hundredths > 0 ? `+${text}` : text
}

const sourceKey = (source: AnalysisSource): string => (source.how === 'ai' ? `ai/${source.source_id ?? ''}` : source.how)

/** An AI is named by the name he gave it in Settings — Latin or not, the same in both languages. */
function sourceName(source: AnalysisSource, words: { own: string; ai: string; none: string }): ReactNode {
  if (source.how !== 'ai') return words[source.how]
  return source.name === null ? words.ai : <bdi>{source.name}</bdi>
}
