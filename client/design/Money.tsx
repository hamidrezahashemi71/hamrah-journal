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
    <span className={`${styles.money} ${styles[tone]} tabular`}>
      {sign}
      {formatMinor(minor)}
      {/* The currency is a free-text field on the account form — `.toUpperCase()` is a no-op on
          Persian, so `ریال` is storable and therefore renderable. The figure itself stays
          left-to-right: digits are neutral characters and Latin numerals stay (UX rule 5). */}
      {currency !== undefined && (
        <span className={styles.currency} dir="auto">
          {' '}
          {currency}
        </span>
      )}
    </span>
  )
}
