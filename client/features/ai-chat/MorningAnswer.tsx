import { parseMorningBlock } from '../../../shared/ai/morning.ts'
import type { AiMessage } from '../../../shared/schemas/ai-thread.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { zoneSeedOf } from './box.ts'
import { AI_CHAT_WORDS } from './locale/index.ts'
import styles from './AiChat.module.css'

/**
 * **The morning card's answer in «گفت‌وگو»** (AI-1B, D-805…): its narrative, and one «ساخت #plan» per zone — the zone's
 * level as the entry, side, stop and target left to him (owner's ruling 2026-10-28), the plan linked to the #analysis
 * the card was saved as. Only here: the card in the day's feed lists the zones as text. A refused answer (FAILED) is
 * shown as it came, with no button — its figures were not in the pack.
 */
export function MorningAnswer({ message, symbol, priceScaleOf, onPlan }: {
  message: AiMessage
  symbol: string
  priceScaleOf: (symbol: string) => number | null
  onPlan?: ((seed: CardSeed) => void) | undefined
}) {
  const words = useWords(AI_CHAT_WORDS)
  const block = message.outcome === 'ANSWERED' ? parseMorningBlock(message.body) : null
  const scale = priceScaleOf(symbol)
  return (
    <li className={styles.answer} data-ai-answer={message.outcome ?? ''} data-ai-morning>
      {block === null
        ? <div dir="auto" className={styles.text}>{message.body}</div>
        : <div dir="auto" className={styles.text}>{block.narrative}</div>}
      {message.outcome === 'FAILED' && <span className={styles.meta}>{words.morning.refusedCard}</span>}
      {block !== null && (
        <ol className={styles.zones}>
          {block.zones.map((zone) => {
            const seed = scale === null || onPlan === undefined ? null : zoneSeedOf(zone, symbol, scale, message.saved_card_id, words.morning.sources[zone.source])
            return (
              <li key={zone.source} className={styles.zone} data-ai-zone={zone.source}>
                <span dir="auto">{words.morning.sources[zone.source]}</span>{' '}
                <span className="tabular" dir="ltr">{zone.level} ({zone.low}–{zone.high})</span>
                {seed !== null && onPlan !== undefined && <Button size="sm" variant="ghost" onClick={() => { onPlan(seed) }} data-ai-zone-plan>{words.makePlan}</Button>}
              </li>
            )
          })}
        </ol>
      )}
      {block !== null && <span className={styles.meta}>{words.morning.atMostTwo}</span>}
    </li>
  )
}
