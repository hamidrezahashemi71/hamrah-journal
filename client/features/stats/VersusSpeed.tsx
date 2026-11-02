import { STATS_MIN_N, type StatsReport } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { STOP_WORDS } from '../cards/kinds/trade/stops/locale/index.ts'
import { durationText } from '../cards/kinds/trade/stops/stopLines.ts'
import { STATS_WORDS } from './locale/index.ts'
import { AmountCells } from './MoneyR.tsx'
import styles from './Stats.module.css'

/**
 * **«مکانیکی در برابر من»** (SIM-4's WHY; the owner's ruling Q3; D-907) — inside the simulator, on the days the mechanical
 * player placed a plan: his closed trades beside its, n, sum and per trade, money first (R5). Two rows, never one figure.
 * With nothing to compare — his journal, a SIM account with no player, no such day — it says what it compares, and that
 * there is none (the brief: "says so on the block when empty").
 */
export function VersusBlock({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const say = words.versus
  const v = report.versus
  return (
    <section className={styles.block} aria-labelledby="stats-versus" data-stats-section="mechanical-vs-me">
      <h2 id="stats-versus" className={styles.heading}>{say.title}</h2>
      {v === null || v.days_n === 0 ? <p className={styles.quiet} data-stats-versus-empty>{say.only}</p> : (
        <>
          <p className={styles.quiet}>{say.days(v.days_n)}</p>
          <table className={styles.table}>
            <thead>
              <tr><td /><th scope="col">n</th><th scope="col">{words.columns.sum}</th><th scope="col">{words.columns.perTrade}</th></tr>
            </thead>
            <tbody>
              <tr data-versus="mine"><th scope="row">{say.me}</th><AmountCells amount={v.mine} currency={report.currency} /></tr>
              <tr data-versus="player"><th scope="row">{say.player}</th><AmountCells amount={v.player} currency={report.currency} /></tr>
            </tbody>
          </table>
        </>
      )}
    </section>
  )
}

/** **Speed** (amendment E; DS §9 S6; D-907) — the median time from an analysis to its plan, and from a plan to its send. */
export function SpeedBlock({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const units = useWords(STOP_WORDS).units
  const say = words.speed
  const line = (figure: { median_s: number | null; n: number }) =>
    figure.n < STATS_MIN_N || figure.median_s === null
      ? <><span className="tabular">n {figure.n}</span> <span className={styles.small}>{words.small}</span></>
      : say.median(durationText(figure.median_s, units), figure.n)
  return (
    <section className={styles.block} aria-labelledby="stats-speed" data-stats-section="speed">
      <h2 id="stats-speed" className={styles.heading}>{say.title}</h2>
      <ul className={styles.facts}>
        <li data-cell="speed-analysis">{say.analysisToPlan}: {line(report.speed.analysis_to_plan)}</li>
        <li data-cell="speed-send">{say.planToSend}: {line(report.speed.plan_to_send)}</li>
      </ul>
    </section>
  )
}
