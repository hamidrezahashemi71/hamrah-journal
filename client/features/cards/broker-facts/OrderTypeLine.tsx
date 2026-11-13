import type { Card } from '../../../../shared/schemas/card.ts'
import { useLanguage, useWords } from '../../../app/locale/useWords.ts'
import styles from '../kinds/shared.module.css'
import { BROKER_FACTS_WORDS } from './locale/index.ts'
import { orderTypeText } from './orderType.ts'

/** «سفارش: Stop» on a `#trade` (GREEN-4, D-983) — one quiet line, or nothing when the order type was not read. */
export function OrderTypeLine({ card }: { card: Pick<Card, 'order_type'> }) {
  const words = useWords(BROKER_FACTS_WORDS)
  const text = orderTypeText(card, useLanguage())
  if (text === null) return null
  return <p className={styles.fact} data-order-type={card.order_type}>{words.order}: <bdi dir="ltr">{text}</bdi></p>
}
