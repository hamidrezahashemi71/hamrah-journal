import { parseMorningBlock } from '../../../shared/ai/morning.ts'
import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { AiMessage } from '../../../shared/schemas/ai-thread.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { CardSeed } from '../cards/kinds/types.ts'
import { PlanOfferButtons } from '../plan-build/PlanOfferButtons.tsx'
import { AI_CHAT_WORDS } from './locale/index.ts'
import styles from './AiChat.module.css'

/**
 * **The morning card's answer in «گفت‌وگو»** (AI-1B, D-805…): its narrative, and per zone «#plan خرید» / «#plan فروش» —
 * a whole plan from the bar pack, the side his press (PLAN-3, D-839; the card in the day's feed offers the same). A
 * refused answer (FAILED) is shown as it came, with no button — its figures were not in the pack.
 */
export function MorningAnswer({ accountId, message, symbol, instruments, onPlan }: {
  accountId: string
  message: AiMessage
  symbol: string
  instruments: readonly Instrument[]
  onPlan?: ((seed: CardSeed) => void) | undefined
}) {
  const words = useWords(AI_CHAT_WORDS)
  const block = message.outcome === 'ANSWERED' ? parseMorningBlock(message.body) : null
  const buildable = onPlan !== undefined && definitionFor(instruments, symbol) !== null
  return (
    <li className={styles.answer} data-ai-answer={message.outcome ?? ''} data-ai-morning>
      {block === null
        ? <div dir="auto" className={styles.text}>{message.body}</div>
        : <div dir="auto" className={styles.text}>{block.narrative}</div>}
      {message.outcome === 'FAILED' && <span className={styles.meta}>{words.morning.refusedCard}</span>}
      {block !== null && buildable && onPlan !== undefined && (
        <PlanOfferButtons accountId={accountId} source={{ message_id: message.id }} offer={{ holds: 'ZONES', symbol, zones: block.zones }} instruments={instruments} onPlan={onPlan} />
      )}
      {block !== null && !buildable && (
        <ol className={styles.zones}>
          {block.zones.map((zone) => (
            <li key={zone.source} className={styles.zone} data-ai-zone={zone.source}>
              <span dir="auto">{words.morning.sources[zone.source]}</span>{' '}
              <span className="tabular" dir="ltr">{zone.level} ({zone.low}–{zone.high})</span>
            </li>
          ))}
        </ol>
      )}
      {block !== null && <span className={styles.meta}>{words.morning.atMostTwo}</span>}
    </li>
  )
}
