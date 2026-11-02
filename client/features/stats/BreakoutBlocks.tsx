import { STATS_MIN_N, type StatsReport } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct } from '../cards/risk/format.ts'
import { BREAKOUT_WORDS } from '../breakouts/locale/index.ts'
import { bucketLabel } from './labels.ts'
import { STATS_WORDS } from './locale/index.ts'
import { AmountCells, MoneyR } from './MoneyR.tsx'
import styles from './Stats.module.css'

/**
 * **BRK-3 A, «پیش‌بینی بریک‌اوت» — was the breakout anticipatable** (the BRK-3 brief; D-907): every plan BRK-2 stamped,
 * taken or not, per bucket of each BRK-1 figure — how many triggered, how many followed, and the money and R per trade
 * of the trades taken from them (R5). Under five triggered, the rate is «نمونه کم»; under five trades, their figures.
 */
export function BreakoutAnticipation({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const brk = useWords(BREAKOUT_WORDS)
  const say = words.breakouts
  const { breakouts, currency } = report
  return (
    <section className={styles.block} aria-labelledby="stats-breakouts" data-stats-section="breakout-anticipation">
      <h2 id="stats-breakouts" className={styles.heading}>{say.title}</h2>
      <p className={styles.quiet}>{say.stamped(breakouts.stamped_n, breakouts.no_trigger_n, brk.outcome.NO_TRIGGER)}</p>
      {breakouts.cells.length === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{say.columns.bucket}</th><th scope="col">{say.columns.triggered}</th><th scope="col">{say.columns.followed}</th>
              <th scope="col">{say.columns.taken}</th><th scope="col">{words.columns.sum}</th><th scope="col">{words.columns.perTrade}</th>
            </tr>
          </thead>
          <tbody>
            {breakouts.cells.map((cell) => (
              <tr key={`${cell.dimension}|${cell.key ?? ''}`} data-breakout={cell.dimension}>
                <th scope="row"><bdi dir="auto">{`${say.dimension[cell.dimension]}: ${bucketLabel(cell.dimension, cell.key, words, brk)}`}</bdi></th>
                <td className="tabular" data-cell="triggered">{cell.triggered_n}</td>
                <td className={cell.triggered_n < STATS_MIN_N ? styles.small : 'tabular'} data-cell="followed">
                  {cell.triggered_n < STATS_MIN_N || cell.follow_bp === null ? words.small : `${String(cell.followed_n)} · ${formatPct(cell.follow_bp)}`}
                </td>
                <AmountCells amount={cell.taken} currency={currency} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/**
 * **BRK-3 B, «ضبط حرکت» — how much of the move was kept** (the BRK-3 brief; D-907): the median capture, and what the best
 * moves offered, what was realised and what was given back — money first, R beside (R5). Under five trades with an
 * excursion reading: their n and «نمونه کم» only.
 */
export function MoveCapture({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const say = words.capture
  const { capture: c, currency } = report
  return (
    <section className={styles.block} aria-labelledby="stats-capture" data-stats-section="move-capture">
      <h2 id="stats-capture" className={styles.heading}>{say.title}</h2>
      {c.n < STATS_MIN_N ? <p className={styles.quiet} data-cell="capture-small">{say.trades(c.n)} · {words.small}</p> : (
        <ul className={styles.facts}>
          <li>{say.trades(c.n)}</li>
          <li data-cell="capture-median">
            {c.capture_n < STATS_MIN_N || c.median_capture_hundredths === null ? <>{say.median('—', c.capture_n)} <span className={styles.small}>{words.small}</span></> : say.median(formatPct(c.median_capture_hundredths), c.capture_n)}
          </li>
          <li data-cell="capture-available">{say.available}: <MoneyR figure={c.available} currency={currency} /></li>
          <li data-cell="capture-realised">{say.realised}: <MoneyR figure={c.realised} currency={currency} /></li>
          <li data-cell="capture-given-back">{say.givenBack}: <MoneyR figure={c.given_back} currency={currency} /></li>
        </ul>
      )}
    </section>
  )
}
