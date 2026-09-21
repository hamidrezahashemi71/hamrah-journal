import { formatScaled } from '../../../shared/price.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { TerminalOrder, TerminalPosition, TerminalSnapshot } from '../../../shared/schemas/terminal.ts'
import { planFillFor, type PlanFill, type PlanNamespace } from '../../../shared/terminal-fill.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { formatLots } from '../cards/risk/format.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { FILL_WORDS } from './locale/index.ts'
import styles from './FillFromTerminal.module.css'

/**
 * **One row per thing in the terminal a `#plan` could be filled from** — each with its own control, or
 * its own refusal naming the two values that disagree.
 *
 * A refusal is **per row**, not per panel: one unmapped symbol must not stop him filling the order
 * beside it. The account binding is the exception and belongs to the panel, because which account the
 * terminal is logged into is a fact about the terminal rather than about any one order.
 *
 * Figures are formatted by the card's own formatters and by nothing written here — the rule the terminal
 * page follows (D-242). A number shown two ways is a number that will eventually be stored two ways.
 */
interface FillRowsProps {
  snapshot: TerminalSnapshot
  instruments: readonly Instrument[]
  onFill: (fill: PlanFill) => void
}

export function FillRows({ snapshot, instruments, onFill }: FillRowsProps) {
  const words = useWords(FILL_WORDS)
  const risk = useWords(RISK_WORDS)

  /**
   * The namespace comes from **which list the row was in**, never from parsing the ticket back apart
   * (D-233): the connector wrote the prefix from the MT5 function it called, and re-deriving it here
   * would be a second opinion about a fact that already has one.
   */
  const rows: { row: TerminalOrder | TerminalPosition; namespace: PlanNamespace }[] = [
    ...snapshot.orders.map((row) => ({ row, namespace: 'ORDER' as const })),
    ...snapshot.positions.map((row) => ({ row, namespace: 'POSITION' as const })),
  ]

  if (rows.length === 0) return <p className={styles.muted}>{words.empty}</p>

  return (
    <ul className={styles.rows}>
      {rows.map(({ row, namespace }) => {
        const outcome = planFillFor(row, namespace, instruments)

        return (
          <li className={styles.row} key={row.ticket} data-ticket={row.ticket}>
            <span className={styles.ticket}>
              <bdi dir="ltr">{row.ticket}</bdi>
            </span>

            {outcome.ok ? (
              <>
                <span className={styles.figures}>
                  <bdi dir="ltr">{outcome.fill.seed.symbol}</bdi>{' '}
                  {outcome.fill.seed.direction === 'LONG' ? risk.fields.long : risk.fields.short}{' '}
                  <bdi dir="ltr">{formatLots(row.volume_lots_hundredths)}</bdi>{' '}
                  <bdi dir="ltr">{formatScaled(row.entry_scaled, outcome.fill.scale)}</bdi>
                </span>
                <Button variant="secondary" size="sm" onClick={() => { onFill(outcome.fill) }}>
                  {words.fill}
                </Button>
              </>
            ) : (
              <span className={styles.refusal} role="status">
                {outcome.refusal.reason === 'unknown-symbol'
                  ? words.unknownSymbol(outcome.refusal.symbol)
                  : words.scaleMismatch(
                      outcome.refusal.symbol,
                      String(outcome.refusal.terminalScale),
                      String(outcome.refusal.journalScale),
                    )}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
