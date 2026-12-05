import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct } from '../cards/risk/format.ts'
import { VeilEye } from '../day-rules/index.ts'
import { DailyChart } from './charts/DailyChart.tsx'
import { SegmentBar } from './charts/SegmentBar.tsx'
import { UnitToggle } from './ExpectancyTiles.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { useStatsMoney } from './statsMoney.tsx'
import { TradeTable } from './TradeTable.tsx'
import { drawnUnit, type StatsUnit } from './unit.ts'
import styles from './Stats.module.css'

/**
 * **«سود و زیان روزانه»** (STATS-1C B2, D-987): the unit chips over the one choice, and the bars with their running total —
 * behind the balance's veil, in R (`drawnUnit`, STATS-HIDE-1).
 */
export function DailyBlock({ report, unit, onUnit }: { report: StatsReport; unit: StatsUnit; onUnit: (unit: StatsUnit) => void }) {
  const words = useWords(STATS_WORDS)
  const money = useStatsMoney()
  const drawn = drawnUnit(unit, money)
  return (
    <section className={styles.block} aria-labelledby="stats-daily" data-stats-section="daily">
      <h2 id="stats-daily" className={styles.heading}>{words.daily.title}</h2>
      {report.daily.length === 0 || report.closed_n === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <>
          <UnitToggle name="stats-unit-daily" unit={drawn} money={money} onChange={onUnit} currency={report.currency} />
          <DailyChart points={report.daily} unit={drawn} money={money} currency={report.currency} />
        </>
      )}
    </section>
  )
}

/**
 * **«نتیجهٔ معامله‌ها»** (STATS-1C B3, his Q3 and Q4; D-987): the win rate — net > 0 over every closed trade, the KPI
 * row's own — then the split as one segmented bar, and its legend in words with each part's n and share.
 */
export function OutcomeBlock({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const say = words.outcomes
  const { win_rate: rate, outcomes } = report
  return (
    <section className={styles.block} aria-labelledby="stats-outcomes" data-stats-section="outcomes">
      <h2 id="stats-outcomes" className={styles.heading}>{say.title}</h2>
      {outcomes.n === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <>
          <p className={styles.quiet} data-cell="outcome-win-rate">{say.winRate(rate.bp === null ? words.equity.noneYet : formatPct(rate.bp), rate.wins_n, rate.n)}</p>
          <SegmentBar outcomes={outcomes} names={say.part} label={say.question} countOf={(n, bp) => say.count(n, bp === null ? words.equity.noneYet : formatPct(bp))} />
        </>
      )}
    </section>
  )
}

/**
 * **The trade table on «آمار»** (STATS-1C B4, D-987): the range's closed trades, newest first, in the one table the day's
 * page draws too (`TradeTable`, UX-10B). Behind a native `<details>`, no sort, filter or paging (scope-warden). Its heading
 * carries the account's eye while its balance is hidden (D-1144): today's rows are the money the veil covers here.
 */
export function TradesTable({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  return (
    <section className={styles.block} aria-labelledby="stats-trades" data-stats-section="trades">
      <div className={styles.headingRow}>
        <h2 id="stats-trades" className={styles.heading}>{words.trades.title}</h2>
        {report.trades.length > 0 && <VeilEye accountId={report.account_id} />}
      </div>
      {report.trades.length === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <details className={styles.details}>
          <summary>{words.trades.summary(report.trades.length)}</summary>
          <TradeTable rows={report.trades} currency={report.currency} accountId={report.account_id} when="date-time" />
        </details>
      )}
    </section>
  )
}
