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

/**
 * How the currency is shown: its code after the figure (`105,303.17 USD`, everywhere by default), or its symbol before
 * it (`$105,303.17`, the month header's tile — HEADER-1, the owner's reference layout). A currency with no symbol here
 * keeps its code either way: the field is free text, and a guessed symbol would be a wrong one.
 */
type CurrencyDisplay = 'code' | 'symbol'

const SYMBOLS: Readonly<Record<string, string>> = { USD: '$', EUR: '€', GBP: '£' }

/** The symbol a currency is shown with, or null when it keeps its code. */
export function currencySymbol(currency: string): string | null {
  return SYMBOLS[currency] ?? null
}

interface MoneyProps {
  minor: number
  tone?: MoneyTone
  currency?: string
  /** Renders a leading + or − . For amounts, not for balances. */
  signed?: boolean
  currencyAs?: CurrencyDisplay
}

export function Money({ minor, tone = 'plain', currency, signed = false, currencyAs = 'code' }: MoneyProps) {
  const sign = signed ? (tone === 'loss' ? '−' : '+') : ''
  const symbol = currencyAs === 'symbol' && currency !== undefined ? currencySymbol(currency) : null
  if (symbol !== null) {
    return (
      <span className={`${styles.money} ${styles[tone]} tabular`} dir="ltr">
        {sign}
        {symbol}
        {formatMinor(minor)}
      </span>
    )
  }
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
