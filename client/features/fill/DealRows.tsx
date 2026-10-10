import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { DealOffer } from '../../../shared/deal-offers.ts'
import type { BrokerClock } from '../../../shared/broker-clock.ts'
import type { Measurement } from '../../../shared/clock-history.ts'
import { formatOffset } from '../clock-notice/offset.ts'
import type { TradeFill } from '../../../shared/trade-fill.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Words } from '../../app/locale/words.ts'
import { Button } from '../../design/index.ts'
import { formatLots } from '../cards/risk/format.ts'
import { RISK_WORDS } from '../cards/risk/locale/index.ts'
import { FILL_WORDS } from './locale/index.ts'
import styles from './FillFromTerminal.module.css'

/**
 * **One row per executed deal in the day's history** — each with its own control, or its own refusal
 * naming what it saw (day 21B). The mirror of `FillRows.tsx`, which does the same for the `#plan`.
 *
 * ## It lists what it cannot fill, on purpose
 *
 * A closing deal, a deal on US30, a deal already recorded — each appears with its reason rather than
 * being filtered out. A list quietly shorter than MetaTrader's History tab is a list he cannot check
 * against it, and *"US30 is not an instrument in this journal"* is the only thing that tells him why the
 * one trade he made on an index is missing.
 *
 * **Every verdict here was computed on the server** (`terminal-deals.ts`). This file renders them and
 * decides nothing: the rules live once, in `shared/trade-fill.ts`.
 *
 * ## The broker's clock, shown either way
 *
 * Each row shows the broker's own stamp, which is what his History tab shows and what gets stored
 * verbatim. When the clock could not be measured, the row says so and the form will open with his own
 * clock instead — nothing claims an instant it could not derive (D-275, D-276).
 *
 * Figures are formatted by the card's own formatters and by nothing written here (D-242): a number shown
 * two ways is a number that will eventually be stored two ways.
 */
interface DealRowsProps {
  offers: readonly DealOffer[]
  clock: BrokerClock | null
  /** The stored measurement the offers were placed by, on a read that could not measure the clock (D-380). */
  clockFrom: Measurement | null
  /**
   * How many balance rows fall on this broker day — his deposits (Addendum B: the day's, not the read
   * window's). Said once, never silently dropped; null when nothing was counted, never a zero nobody read.
   */
  omitted: number | null
  /**
   * The account's currency, for the one refusal that names money (the owner's §25 ruling, 2026-10-07: a
   * fee reads in dollars, not in minor units). Threaded rather than looked up, like `instruments`.
   */
  currency: string
  onFill: (fill: TradeFill) => void
}

export function DealRows({ offers, clock, clockFrom, omitted, currency, onFill }: DealRowsProps) {
  const words = useWords(FILL_WORDS)
  const risk = useWords(RISK_WORDS)

  if (offers.length === 0) {
    return (
      <>
        <h4 className={styles.title}>{words.deals.title}</h4>
        <p className={styles.muted}>{words.deals.empty}</p>
        {omitted !== null && omitted > 0 && <p className={styles.muted}>{words.deals.omitted(String(omitted))}</p>}
      </>
    )
  }

  return (
    <>
      <h4 className={styles.title}>{words.deals.title}</h4>
      {clockFrom !== null ? (
        <p className={styles.muted} role="status" data-fill-clock-from>
          {words.deals.clockFrom(clockFrom.broker_day, formatOffset(clockFrom.offset_minutes))}
        </p>
      ) : clock !== null && clock.state === 'unmeasurable' && (
        <p className={styles.muted} role="status">
          {words.deals.clockUnmeasurable}
        </p>
      )}

      <ul className={styles.rows}>
        {offers.map(({ deal, outcome }) => (
          <li className={styles.row} key={deal.ticket} data-ticket={deal.ticket}>
            <span className={styles.ticket}>
              <bdi dir="ltr">{deal.ticket}</bdi>
            </span>

            {outcome.ok ? (
              <>
                <span className={styles.figures}>
                  <bdi dir="ltr">{outcome.fill.seed.symbol}</bdi>{' '}
                  {outcome.fill.seed.direction === 'LONG' ? risk.fields.long : risk.fields.short}{' '}
                  <bdi dir="ltr">{formatLots(deal.volume_lots_hundredths)}</bdi>{' '}
                  <bdi dir="ltr">{formatScaled(deal.price_scaled, outcome.fill.scale)}</bdi>{' '}
                  <bdi dir="ltr">{outcome.fill.broker_time.replace('T', ' ')}</bdi>
                </span>
                <Button variant="secondary" size="sm" onClick={() => { onFill(outcome.fill) }}>
                  {words.deals.fill}
                </Button>
                {/* Placed with an offset no measurement of the deal's own date vouches for (23B-5, D-358). */}
                {outcome.fill.clock_assumed && (
                  <span className={`${styles.muted} ${styles.wholeLine}`} data-fill-clock-assumed>{words.deals.clockAssumed}</span>
                )}
              </>
            ) : (
              <>
                <span className={styles.refusal} role="status">
                  {refusalText(outcome.refusal, words, deal.symbol, currency)}
                </span>
                {/*
                  **The one refusal that keeps its control, disabled** (21C). This row was fillable a
                  moment ago and he pressed it; a button that is there and dead says *done*, where an
                  absent one says *never offered* — and the row keeps its shape in a list that is read by
                  scanning (UX rule 9). The other four were never offered, so they show nothing.

                  A condition on a refusal's `reason`, not on a card kind: the registry rule (rule 7) is
                  about kinds, and `refusalText` below is still the only exhaustive switch here.
                */}
                {outcome.refusal.reason === 'ticket-taken' && (
                  <Button variant="secondary" size="sm" disabled>
                    {words.deals.fill}
                  </Button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>

      {omitted !== null && omitted > 0 && <p className={styles.muted}>{words.deals.omitted(String(omitted))}</p>}
    </>
  )
}

/**
 * Each refusal in his own words, naming what it saw. No `default` branch and no fallback string: the
 * union is exhaustive, so a sixth refusal is a compile error here rather than a blank row on screen —
 * which is the silent-fallback failure `SPEC.md` §8 forbids.
 */
function refusalText(
  refusal: Exclude<DealOffer['outcome'], { ok: true }>['refusal'],
  words: Words<(typeof FILL_WORDS)['en']>,
  symbol: string,
  currency: string,
) {
  switch (refusal.reason) {
    case 'unknown-symbol':
      return words.unknownSymbol(refusal.symbol)
    case 'scale-mismatch':
      return words.scaleMismatch(refusal.symbol, String(refusal.terminalScale), String(refusal.journalScale))
    case 'not-an-opening-deal':
      return words.deals.notAnOpening(symbol)
    /**
     * **In dollars, not in minor units** (the owner's §25 ruling, 2026-10-07). `formatMinor` is the one
     * display formatter (rule 1), and the sign stays the broker's: a charge reads negative on his History
     * tab, and a figure quietly flipped here would not match the screen he is checking against.
     */
    case 'fee-charged':
      return words.deals.feeCharged(`${formatMinor(refusal.fee_minor)} ${currency}`)
    case 'ticket-taken':
      return words.deals.alreadyRecorded(refusal.ticket)
  }
}
