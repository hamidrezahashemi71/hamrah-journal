import { formatMinor } from '../../shared/money.ts'
import styles from './Money.module.css'

/**
 * The only component that renders money, and `formatMinor` is the only function that formats
 * it (CLAUDE.md rule 1). Everywhere else in the app money is an integer number of minor units.
 *
 * `tone` is explicit rather than derived from the sign, because the two are not the same
 * question: a Result card's profit of 0 is not "neutral", and the running balance is not
 * "profit" merely because it is positive.
 */
type MoneyTone = 'plain' | 'profit' | 'loss'

interface MoneyProps {
  minor: number
  tone?: MoneyTone
  currency?: string
  /** Renders a leading + or − . For amounts, not for balances. */
  signed?: boolean
}

export function Money({ minor, tone = 'plain', currency, signed = false }: MoneyProps) {
  const sign = signed ? (tone === 'loss' ? '−' : '+') : ''
  return (
    // `dir="ltr"` isolates the figure from the paragraph around it (PHASE3 spec §4, D-155). Without it, in a
    // right-to-left page the sign, the digits and the currency are separate bidi runs and the page reorders
    // them: `+125.50` read `125.50+`, and `10,125.50 USD` read `USD10,125.50` beside MetaTrader.
    <span className={`${styles.money} ${styles[tone]} tabular`} dir="ltr">
      {sign}
      {formatMinor(minor)}
      {/* The currency is a free-text field on the account form — `.toUpperCase()` is a no-op on
          Persian, so `ریال` is storable and therefore renderable. It keeps `dir="auto"` inside the
          isolated figure, so a Persian currency still shapes and sits after the amount. */}
      {currency !== undefined && (
        <span className={styles.currency} dir="auto">
          {' '}
          {currency}
        </span>
      )}
    </span>
  )
}
