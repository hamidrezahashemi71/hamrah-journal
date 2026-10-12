import type { ExitLevel } from '../../../../shared/exit-slippage.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { formatLots } from '../risk/format.ts'
import { exitPriceText, slippageText, useClosedPart, useExitSlippage, type ExitPrice } from './exitFacts.ts'
import { BROKER_FACTS_WORDS } from './locale/index.ts'
import styles from './BrokerFacts.module.css'

/**
 * **The exit price and its slippage, in the two places they are read** (EXIT-PRICE part 1, D-462) — two components
 * rather than one with a flag (rule 12): a line of its own on the `#result`, and figures inside the `#trade`'s outcome
 * line, one set per close.
 *
 * Both draw nothing for a card with no exit price, and no slippage unless the day read derived one: a hand close, a
 * reason that was not read and a trade the recorder never saw all read as a price alone. Numbers stay Latin and
 * isolated; the level is named, so a stop's slippage is never read as a target's.
 *
 * **And, when the close was only a part of its trade, which part** (UX-5, D-498): `1.65 of 3.30`, from the day read
 * like the slippage. A close of the whole trade says nothing, and each part stands without the others — a result
 * whose price was never read still says how much it closed.
 */

type ExitCard = Pick<Card, 'id'> & ExitPrice

function useExit(card: ExitCard) {
  const words = useWords(BROKER_FACTS_WORDS)
  const slippage = useExitSlippage(card.id)
  const price = exitPriceText(card)
  const closed = useClosedPart(card.id)
  const labels: Record<ExitLevel, string> = { STOP: words.stopSlippage, TARGET: words.targetSlippage }
  return {
    words,
    price,
    part: closed === null ? null : words.partOf(formatLots(closed.closed), formatLots(closed.of)),
    slippage:
      slippage === null || card.exit_price_scale === null
        ? null
        : { against: slippage.against, label: labels[slippage.against], text: slippageText(slippage, card.exit_price_scale) },
  }
}

/** On the `#result`, under what the deal charged: `Exit price 4160.48 · stop slippage −0.25`, in that line's own idiom. */
export function ExitLine({ card }: { card: ExitCard }) {
  const { words, price, slippage, part } = useExit(card)
  if (price === null && part === null) return null
  return (
    <p className={styles.line} data-exit-line>
      {part !== null && (
        <span className={styles.part} data-closed-part>
          <span className={styles.label}>{words.closedPart}</span>
          <span className={styles.value}>{part}</span>
        </span>
      )}
      {price !== null && (
        <span className={styles.part}>
          <span className={styles.label}>{words.exitPrice}</span>
          <span className={styles.value} dir="ltr" data-exit-price>{price}</span>
        </span>
      )}
      {slippage !== null && (
        <span className={styles.part} data-exit-slippage={slippage.against}>
          <span className={styles.label}>{slippage.label}</span>
          <span className={styles.value} dir="ltr">{slippage.text}</span>
        </span>
      )}
    </p>
  )
}

/** After a close's broker time in the outcome line: ` · 1.65 of 3.30 · 4160.48 · stop slippage −0.25` — each part only when known. */
export function ExitFigures({ card }: { card: ExitCard }) {
  const { price, slippage, part } = useExit(card)
  return (
    <>
      {part !== null && (
        <>
          {' · '}
          <span data-closed-part>{part}</span>
        </>
      )}
      {price !== null && (
        <>
          {' · '}
          <bdi dir="ltr" data-exit-price>{price}</bdi>
        </>
      )}
      {slippage !== null && (
        <>
          {' · '}
          <span data-exit-slippage={slippage.against}>
            {slippage.label} <bdi dir="ltr">{slippage.text}</bdi>
          </span>
        </>
      )}
    </>
  )
}
