import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct, formatRr } from '../cards/risk/format.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { DailyChart } from './charts/DailyChart.tsx'
import { SegmentBar } from './charts/SegmentBar.tsx'
import { UnitToggle } from './ExpectancyTiles.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { MoneyR } from './MoneyR.tsx'
import { usePlayName } from './PlaysTable.tsx'
import type { StatsUnit } from './unit.ts'
import styles from './Stats.module.css'

/** **«سود و زیان روزانه»** (STATS-1C B2, D-987): the unit chips over the one choice, and the bars with their running total. */
export function DailyBlock({ report, unit, onUnit }: { report: StatsReport; unit: StatsUnit; onUnit: (unit: StatsUnit) => void }) {
  const words = useWords(STATS_WORDS)
  return (
    <section className={styles.block} aria-labelledby="stats-daily" data-stats-section="daily">
      <h2 id="stats-daily" className={styles.heading}>{words.daily.title}</h2>
      {report.daily.length === 0 || report.closed_n === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <>
          <UnitToggle name="stats-unit-daily" unit={unit} onChange={onUnit} currency={report.currency} />
          <DailyChart points={report.daily} unit={unit} currency={report.currency} />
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
 * **The trade table — new on «آمار»** (STATS-1C B4, D-987): the range's closed trades, newest first — day and time,
 * setup, net · R, his «طبق پلن» answer in the review form's words, and the R:R its prices planned (a ratio, as on the
 * card). Behind a native `<details>`, no sort, filter or paging (scope-warden).
 */
export function TradesTable({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const columns = words.trades.columns
  const answer = useWords(REVIEW_WORDS).answer
  const playName = usePlayName()
  return (
    <section className={styles.block} aria-labelledby="stats-trades" data-stats-section="trades">
      <h2 id="stats-trades" className={styles.heading}>{words.trades.title}</h2>
      {report.trades.length === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <details className={styles.details}>
          <summary>{words.trades.summary(report.trades.length)}</summary>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{columns.day}</th><th scope="col">{columns.setup}</th><th scope="col">{columns.net}</th>
                <th scope="col">{columns.adherence}</th><th scope="col">{columns.rr}</th>
              </tr>
            </thead>
            <tbody>
              {report.trades.map((row) => (
                <tr key={row.card_id} data-trade={row.card_id}>
                  <th scope="row"><bdi className="tabular" dir="ltr">{row.journal_day} {row.occurred_at.slice(11, 16)}</bdi></th>
                  <td><bdi dir="auto">{playName(row.setup)}</bdi></td>
                  <td data-cell="net"><MoneyR figure={row.figure} currency={report.currency} /></td>
                  <td data-cell="adherence">{row.plan_adherence === null ? answer.blank : answer[row.plan_adherence]}</td>
                  <td className="tabular" data-cell="rr">{row.rr_hundredths === null ? words.equity.noneYet : formatRr(row.rr_hundredths)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  )
}
