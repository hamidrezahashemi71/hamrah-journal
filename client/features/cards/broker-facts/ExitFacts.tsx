import type { ExitLevel } from '../../../../shared/exit-slippage.ts'
import type { Card } from '../../../../shared/schemas/card.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { exitPriceText, slippageText, useExitSlippage, type ExitPrice } from './exitFacts.ts'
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
 */

type ExitCard = Pick<Card, 'id'> & ExitPrice

function useExit(card: ExitCard) {
  const words = useWords(BROKER_FACTS_WORDS)
  const slippage = useExitSlippage(card.id)
  const price = exitPriceText(card)
  const labels: Record<ExitLevel, string> = { STOP: words.stopSlippage, TARGET: words.targetSlippage }
  return {
    words,
    price,
    slippage:
      slippage === null || card.exit_price_scale === null
        ? null
        : { against: slippage.against, label: labels[slippage.against], text: slippageText(slippage, card.exit_price_scale) },
  }
}

/** On the `#result`, under what the deal charged: `Exit price 4160.48 · stop slippage −0.25`, in that line's own idiom. */
export function ExitLine({ card }: { card: ExitCard }) {
  const { words, price, slippage } = useExit(card)
  if (price === null) return null
  return (
    <p className={styles.line} data-exit-line>
      <span className={styles.part}>
        <span className={styles.label}>{words.exitPrice}</span>
        <span className={styles.value} dir="ltr" data-exit-price>{price}</span>
      </span>
      {slippage !== null && (
        <span className={styles.part} data-exit-slippage={slippage.against}>
          <span className={styles.label}>{slippage.label}</span>
          <span className={styles.value} dir="ltr">{slippage.text}</span>
        </span>
      )}
    </p>
  )
}

/** After a close's broker time in the outcome line: ` · 4160.48 · stop slippage −0.25` — each part only when known. */
export function ExitFigures({ card }: { card: ExitCard }) {
  const { price, slippage } = useExit(card)
  if (price === null) return null
  return (
    <>
      {' · '}
      <bdi dir="ltr" data-exit-price>{price}</bdi>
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
