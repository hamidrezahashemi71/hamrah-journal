import type { StatsReport } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct } from '../cards/risk/format.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { ExpectancyFigure } from './ExpectancyTiles.tsx'
import { STATS_WORDS } from './locale/index.ts'
import { MoneyR } from './MoneyR.tsx'
import styles from './Stats.module.css'

/**
 * **A setup's name as «آمار» says it** (STATS-1C): the dataset's spelling, his «بدون ستاپ» for `none` and «انتخاب نشده»
 * for never tagged — the review form's own words (§48), so a play reads the same on the card and here.
 */
export function usePlayName(): (value: string | null) => string {
  const setup = useWords(REVIEW_WORDS).setup
  return (value) => (value === null ? setup.blank : value === 'none' ? setup.none : value)
}

/**
 * **By play** (STATS-1C A4, D-986). A play is the trade's setup as the dataset spells it — a version each; his «بدون
 * ستاپ» and the never-tagged are rows of their own (the review form's own words for them), never dropped. Each row: n,
 * win rate, expectancy with its interval, net — money first (R5), the server's order (net, the most first).
 */
export function PlaysTable({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const columns = words.plays.columns
  const name = usePlayName()
  return (
    <section className={styles.block} aria-labelledby="stats-plays" data-stats-section="plays">
      <h2 id="stats-plays" className={styles.heading}>{words.plays.title}</h2>
      {report.plays.length === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{columns.play}</th><th scope="col">n</th><th scope="col">{columns.winRate}</th>
              <th scope="col">{columns.expectancy}</th><th scope="col">{columns.net}</th>
            </tr>
          </thead>
          <tbody>
            {report.plays.map((row) => (
              <tr key={row.setup ?? ''} data-play={row.setup ?? ''}>
                <th scope="row"><bdi dir="auto">{name(row.setup)}</bdi></th>
                <td className="tabular" data-cell="n">{row.n}</td>
                <td className="tabular" data-cell="win-rate">{formatPct(row.win_bp)}</td>
                <td data-cell="expectancy"><ExpectancyFigure figure={row.expectancy} currency={report.currency} /></td>
                <td data-cell="net"><MoneyR figure={row.total} currency={report.currency} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
