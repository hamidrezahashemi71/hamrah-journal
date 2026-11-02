import { STATS_MIN_N, type StatsReport } from '../../../shared/schemas/stats.ts'
import type { ProcessCell } from '../../../shared/schemas/stats-blocks.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { STATS_WORDS } from './locale/index.ts'
import { MoneyR } from './MoneyR.tsx'
import styles from './Stats.module.css'
import blocks from './StatsBlocks.module.css'

/**
 * **Jeff's 2×2 — process right or broken × money won or lost** (amendment C; D-905). Every closed trade of the range in
 * exactly one cell, n in every cell, its sum and per-trade money first with R beside (R5), and the trades behind it in
 * a native disclosure. A cell under five trades shows its n and «نمونه کم» only, its list by day and time with no figure
 * (the owner's ruling R2). The only words besides the labels are his two captions.
 */
export function ProcessBlock({ report }: { report: StatsReport }) {
  const words = useWords(STATS_WORDS)
  const say = words.process
  const cell = (id: ProcessCell, caption: string | null) => {
    const { amount, trades } = report.process[id]
    const small = amount.n < STATS_MIN_N
    return (
      <td className={blocks.cell} data-cell={`process-${id}`}>
        <span className="tabular">n {amount.n}</span>
        {small || amount.per_trade === null ? <span className={styles.small}> {words.small}</span> : (
          <span className={blocks.figures}>
            <span>{words.columns.sum}: <MoneyR figure={amount.sum} currency={report.currency} /></span>
            <span>{words.columns.perTrade}: <MoneyR figure={amount.per_trade} currency={report.currency} /></span>
          </span>
        )}
        {caption !== null && <span className={blocks.caption}>{caption}</span>}
        {trades.length > 0 && (
          <details className={blocks.list}>
            <summary>{say.trades(trades.length)}</summary>
            <ul>
              {trades.map((trade) => (
                <li key={trade.card_id} data-cell="process-trade">
                  <bdi className="tabular" dir="ltr">{trade.journal_day} {trade.occurred_at.slice(11, 16)}</bdi>
                  {!small && <> <MoneyR figure={trade.figure} currency={report.currency} /></>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </td>
    )
  }
  return (
    <section className={styles.block} aria-labelledby="stats-process" data-stats-section="jeff-2x2">
      <h2 id="stats-process" className={styles.heading}>{say.title}</h2>
      <table className={`${styles.table} ${blocks.grid}`}>
        <thead>
          <tr><td /><th scope="col">{say.won}</th><th scope="col">{say.lost}</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">{say.right}</th>{cell('RIGHT_WON', null)}{cell('RIGHT_LOST', say.captionLost)}</tr>
          <tr><th scope="row">{say.broken}</th>{cell('BROKEN_WON', say.captionWon)}{cell('BROKEN_LOST', null)}</tr>
        </tbody>
      </table>
    </section>
  )
}
