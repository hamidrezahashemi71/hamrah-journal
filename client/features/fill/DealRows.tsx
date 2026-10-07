import { formatScaled } from '../../../shared/price.ts'
import type { DealOffer } from '../../../server/http/terminal-deals.ts'
import type { BrokerClock } from '../../../shared/broker-clock.ts'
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
  /** How many balance rows the connector left out — his deposits. Said once, never silently dropped. */
  omitted: number
  onFill: (fill: TradeFill) => void
}

export function DealRows({ offers, clock, omitted, onFill }: DealRowsProps) {
  const words = useWords(FILL_WORDS)
  const risk = useWords(RISK_WORDS)

  if (offers.length === 0) {
    return (
      <>
        <h4 className={styles.title}>{words.deals.title}</h4>
        <p className={styles.muted}>{words.deals.empty}</p>
        {omitted > 0 && <p className={styles.muted}>{words.deals.omitted(String(omitted))}</p>}
      </>
    )
  }

  return (
    <>
      <h4 className={styles.title}>{words.deals.title}</h4>
      {clock !== null && clock.state === 'unmeasurable' && (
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
              </>
            ) : (
              <span className={styles.refusal} role="status">
                {refusalText(outcome.refusal, words, deal.symbol)}
              </span>
            )}
          </li>
        ))}
      </ul>

      {omitted > 0 && <p className={styles.muted}>{words.deals.omitted(String(omitted))}</p>}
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
) {
  switch (refusal.reason) {
    case 'unknown-symbol':
      return words.unknownSymbol(refusal.symbol)
    case 'scale-mismatch':
      return words.scaleMismatch(refusal.symbol, String(refusal.terminalScale), String(refusal.journalScale))
    case 'not-an-opening-deal':
      return words.deals.notAnOpening(symbol)
    case 'fee-charged':
      return words.deals.feeCharged(String(refusal.fee_minor))
    case 'ticket-taken':
      return words.deals.alreadyRecorded(refusal.ticket)
  }
}
