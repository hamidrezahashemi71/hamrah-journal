import { formatScaled } from '../../../shared/price.ts'
import type { TerminalOrder, TerminalPosition } from '../../../shared/schemas/terminal.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatLots } from '../cards/risk/format.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { TERMINAL_WORDS } from './locale/index.ts'
import styles from './TerminalPage.module.css'

/**
 * One dense table of what the terminal holds — pending orders or open positions (day 16).
 *
 * Every figure arrived as an integer and is formatted here, once, by the same formatters a card uses. The ticket
 * is shown exactly as it is namespaced (`ORDER:<n>`, `POSITION:<n>`, D-233), so nobody reads a bare number. Figures
 * and tickets are isolated left to right, so a right-to-left page does not reorder them (D-163).
 */
type Row = TerminalOrder | TerminalPosition

interface TerminalTableProps {
  title: string
  empty: string
  rows: readonly Row[]
}

const NO_VALUE = '—'

function price(value: number | null, scale: number): string {
  return value === null ? NO_VALUE : formatScaled(value, scale)
}

export function TerminalTable({ title, empty, rows }: TerminalTableProps) {
  const words = useWords(TERMINAL_WORDS)
  const risk = useWords(RISK_WORDS)

  return (
    <section className={styles.section} aria-label={title}>
      <h2 className={styles.heading}>
        {title}
        <span className={styles.count}>{rows.length}</span>
      </h2>
      {rows.length === 0 ? (
        <p className={styles.muted}>{empty}</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{words.ticket}</th>
                <th scope="col">{risk.fields.symbol}</th>
                <th scope="col">{risk.fields.direction}</th>
                <th scope="col" className={styles.figure}>{risk.fields.volume}</th>
                <th scope="col" className={styles.figure}>{risk.position.entry}</th>
                <th scope="col" className={styles.figure}>{risk.position.stop}</th>
                <th scope="col" className={styles.figure}>{risk.position.target}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.ticket} data-ticket={row.ticket}>
                  <td><bdi dir="ltr" className={styles.ticket}>{row.ticket}</bdi></td>
                  <td><bdi dir="ltr">{row.symbol}</bdi></td>
                  <td>
                    {row.direction === 'LONG' ? risk.fields.long : risk.fields.short}
                    {'pending_type' in row && <bdi dir="ltr" className={styles.pendingType}>{row.pending_type}</bdi>}
                  </td>
                  <td className={styles.figure}><bdi dir="ltr">{formatLots(row.volume_lots_hundredths)}</bdi></td>
                  <td className={styles.figure}>
                    <bdi dir="ltr">{price(row.entry_scaled, row.price_scale)}</bdi>
                    {'trigger_scaled' in row && row.trigger_scaled !== null && (
                      <bdi dir="ltr" className={styles.trigger}>@ {price(row.trigger_scaled, row.price_scale)}</bdi>
                    )}
                  </td>
                  <td className={styles.figure}><bdi dir="ltr">{price(row.stop_scaled, row.price_scale)}</bdi></td>
                  <td className={styles.figure}><bdi dir="ltr">{price(row.target_scaled, row.price_scale)}</bdi></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
