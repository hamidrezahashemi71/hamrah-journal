import { VALUE_LABELS } from '../../../shared/card-revisions/labels.ts'
import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { formatPct, formatRr } from '../cards/risk/format.ts'
import { EquityChart } from './charts/EquityChart.tsx'
import { MissedPlaysTable } from './MissedPlays.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { MoneyR } from './MoneyR.tsx'
import { useStatsMoney } from './statsMoney.tsx'
import styles from './Stats.module.css'

/**
 * **«اجرای پلن» — the block the page opens with** (Toma, the brief's amendment A; D-896): "how effectively did I execute
 * the plan?", as counts with their n and no sentence of judgement.
 */
export function ExecutionBlock({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS).execution
  const language = useLanguage()
  const e = report.execution
  const reasons = e.exits.by_reason.map((one) => `${VALUE_LABELS.exit_why?.[one.reason]?.[language] ?? one.reason} ${String(one.n)}`).join(' · ')
  return (
    <section className={styles.block} aria-labelledby="stats-execution" data-stats-section="execution">
      <h2 id="stats-execution" className={styles.heading}>{words.title}</h2>
      <ul className={styles.facts}>
        <li>{words.fromPlan(e.from_plan_n, e.trades_n)}</li>
        <li>{words.adherence(e.adherence.yes, e.adherence.partly, e.adherence.no, e.adherence.unanswered)}</li>
        <li>{words.exits(e.exits.by_plan_n, e.exits.closes_n, e.exits.other_n, e.exits.unread_n)}{reasons === '' ? null : <span className={styles.quiet}> ({reasons})</span>}</li>
        <li>{words.gates(e.gated_n, e.trades_n, e.gate_rows_n)}</li>
        <li>{words.mistakes(e.mistakes_per_trade_hundredths === null ? '—' : formatRr(e.mistakes_per_trade_hundredths), e.mistakes_n, e.trades_n)}</li>
        <li>{words.outside(e.setup_outside_n, e.setup_known_n)}</li>
      </ul>
    </section>
  )
}

/**
 * **«منحنی اکوئیتی»** (Toma, amendment B; D-897): the chart, then profit factor with its one caption, the largest fall,
 * the longest losing streak and the worst day — each in money first, R beside it (R5).
 */
export function EquityBlock({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS).equity
  const { equity, currency } = report
  const pf = equity.profit_factor
  const money = useStatsMoney()
  return (
    <section className={styles.block} aria-labelledby="stats-equity" data-stats-section="equity">
      <h2 id="stats-equity" className={styles.heading}>{words.title}</h2>
      <EquityChart points={equity.points} currency={currency} money={money} r31Trailing={report.caps.total.state === 'trailing'} />
      <ul className={styles.facts}>
        <li data-cell="pf">{pf.hundredths === null ? words.noLoss(pf.n) : words.profitFactor(formatRr(pf.hundredths), pf.n)} <span className={styles.quiet}>{words.caption}</span></li>
        <li data-cell="drawdown">
          {words.drawdown}: {equity.max_drawdown === null ? words.noneYet : (
            <><MoneyR figure={equity.max_drawdown.fall} currency={currency} /> · {words.ofPeak(equity.max_drawdown.bp === null ? '—' : formatPct(equity.max_drawdown.bp), equity.max_drawdown.n)}</>
          )}
        </li>
        <li data-cell="streak">
          {words.streak}: {equity.losing_streak === null ? words.noneYet : (
            <>{words.trades(equity.losing_streak.n)} · <MoneyR figure={equity.losing_streak.total} currency={currency} /></>
          )}
        </li>
        <li data-cell="worst-day">
          {words.worstDay}: {equity.worst_day === null ? words.noneYet : (
            <><bdi className="tabular" dir="ltr">{equity.worst_day.day}</bdi> · <MoneyR figure={equity.worst_day.total} currency={currency} /></>
          )}
        </li>
      </ul>
    </section>
  )
}

/**
 * **The missed setups** — how many he marked «از دست رفت», and GREEN-3's verdict of each; since PLAY-1A, the same per
 * play, hypothetical and apart (`MissedPlaysTable`, D-994).
 */
export function MissedBlock({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS).missed
  const m = report.missed
  return (
    <section className={styles.block} aria-labelledby="stats-missed" data-stats-section="missed">
      <h2 id="stats-missed" className={styles.heading}>{words.title}</h2>
      <p>{words.line(m.n, m.target, m.stop, m.neither, m.ambiguous, m.unread)}</p>
      <MissedPlaysTable report={report} />
    </section>
  )
}
