import type { Cell, StatsReport } from '../../../shared/schemas/stats.ts'
import { useLanguage, useWords } from '../../app/locale/useWords.ts'
import { REVIEW_WORDS } from '../cards/kinds/trade/review/locale/index.ts'
import { STAMP_WORDS } from '../cards/kinds/trade/stamps/locale/index.ts'
import { cellValue } from './labels.ts'
import { STATS_WORDS } from './locale/index.ts'
import { AmountCells } from './MoneyR.tsx'
import styles from './Stats.module.css'

/** The table head the cell lists share: what the cell is, its n, its total and its mean — money first in each (R5). */
function Head({ first }: { first: string }) {
  const words = useWords(STATS_WORDS).columns
  return (
    <thead>
      <tr><th scope="col">{first}</th><th scope="col">n</th><th scope="col">{words.sum}</th><th scope="col">{words.perTrade}</th></tr>
    </thead>
  )
}

function useCellName(): (cell: Cell) => string {
  const words = useWords(STATS_WORDS)
  const sessions = useWords(STAMP_WORDS).session
  const language = useLanguage()
  return (cell) => `${words.dimension[cell.dimension]}: ${cellValue(cell, words, sessions, language)}`
}

/**
 * **«چه چیزی کار می‌کند» / «چه چیزی هزینه داشت»** (G-RES; D-896): the server's own order — the most money first, or the
 * most lost first. A label and figures per row; no word of advice anywhere (the brief's standing rule).
 */
export function CellTable({ title, cells, currency, id }: { title: string; cells: readonly Cell[]; currency: string; id: string }) {
  const words = useWords(STATS_WORDS)
  const name = useCellName()
  return (
    <section className={styles.block} aria-labelledby={id} data-stats-section={id}>
      <h2 id={id} className={styles.heading}>{title}</h2>
      {cells.length === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <table className={styles.table}>
          <Head first={words.columns.cell} />
          <tbody>
            {cells.map((cell) => (
              <tr key={`${cell.dimension}|${cell.key ?? ''}`}>
                <th scope="row"><bdi dir="auto">{name(cell)}</bdi></th>
                <AmountCells amount={cell.amount} currency={currency} />
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** **The mistake table** — every tag of the registry, PRE_SPEND among them; a row under five trades shows its n only. */
export function MistakeTable({ rows, currency }: { rows: StatsReport['mistakes']; currency: string }) {
  const words = useWords(STATS_WORDS)
  const tags = useWords(REVIEW_WORDS).mistake
  return (
    <section className={styles.block} aria-labelledby="stats-mistakes" data-stats-section="mistakes">
      <h3 id="stats-mistakes" className={styles.subheading}>{words.mistakes}</h3>
      <table className={styles.table}>
        <Head first={words.mistakes} />
        <tbody>
          {rows.map((row) => (
            <tr key={row.tag} data-mistake={row.tag}>
              <th scope="row">{tags[row.tag]}</th>
              <AmountCells amount={row.amount} currency={currency} />
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** **«نمونه کم»** — every cell under five trades: its name and its n, and no figure (the owner's ruling R2). */
export function SmallSamples({ cells }: { cells: readonly Cell[] }) {
  const words = useWords(STATS_WORDS)
  const name = useCellName()
  return (
    <section className={styles.block} aria-labelledby="stats-small" data-stats-section="small">
      <h2 id="stats-small" className={styles.heading}>{words.smallTitle}</h2>
      {cells.length === 0 ? <p className={styles.quiet}>{words.none}</p> : (
        <ul className={styles.smallList}>
          {cells.map((cell) => (
            <li key={`${cell.dimension}|${cell.key ?? ''}`} data-cell="small"><bdi dir="auto">{name(cell)}</bdi> <span className="tabular">n {cell.amount.n}</span> <span className={styles.small}>{words.small}</span></li>
          ))}
        </ul>
      )}
    </section>
  )
}
