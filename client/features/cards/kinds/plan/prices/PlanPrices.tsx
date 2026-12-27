import { definitionFor } from '../../../../../../shared/instrument-definition.ts'
import type { Card } from '../../../../../../shared/schemas/card.ts'
import type { Instrument } from '../../../../../../shared/schemas/instrument.ts'
import { useWords } from '../../../../../app/locale/useWords.ts'
import { RISK_WORDS } from '../../../risk/locale/index.ts'
import { PLAN_PARTS_WORDS } from '../parts/locale/index.ts'
import { PLAN_PRICE_WORDS } from './locale/index.ts'
import { planPricesOf, type Prices } from './planPrices.ts'
import styles from './PlanPrices.module.css'

/**
 * **A folded #plan says its three prices** (UX-12 item 10, his rulings (a)–(e) of 2026-11-23 15:16; D-1109) — the shell's `glance`:
 * «E 3607.35  SL 3611.63  TP 3598.80», each figure in its line's colour on his chart, its short mark before it in the faint
 * ink, so the colour is never the only carrier (law 1). One left-to-right run in either language (prices are a mirroring
 * exception, law 5), named for a screen reader by the card's own captions. Nothing at all for a plan with no price.
 */
export function PlanPrices({ card, instruments }: { readonly card: Prices & Pick<Card, 'symbol'>; readonly instruments: readonly Instrument[] }) {
  const words = useWords(PLAN_PRICE_WORDS)
  const captions = { ...useWords(RISK_WORDS).position, target2: useWords(PLAN_PARTS_WORDS).form.target2 }
  const prices = planPricesOf(card, definitionFor(instruments, card.symbol)?.price_scale ?? null)
  if (prices.length === 0) return null
  return (
    <bdi dir="ltr" role="group" className={styles.prices} aria-label={prices.map((price) => `${captions[price.of]} ${price.value}`).join(words.list)} data-plan-prices>
      {prices.map((price) => (
        <span key={price.of} className={styles.pair} data-price={price.of}>
          <span className={styles.mark}>{words[price.of]}</span> <span className={`${styles.figure} tabular`}>{price.value}</span>
        </span>
      ))}
    </bdi>
  )
}
