import { definitionFor } from '../../../shared/instrument-definition.ts'
import type { AiMessage } from '../../../shared/schemas/ai-thread.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import { ScenarioRows } from '../cards/kinds/analysis/scenario/ScenarioRows.tsx'
import type { CardSeed } from '../cards/kinds/types.ts'
import { PlanOfferButtons } from '../plan-build/PlanOfferButtons.tsx'
import { answerOf } from './box.ts'
import { AI_CHAT_WORDS } from './locale/index.ts'
import styles from './AiChat.module.css'

/**
 * One message: his question, or Claude's answer with its two buttons. Its scenario is drawn as rows — the same rows a
 * scenario he writes in a card is drawn as (UX-7 item 8) — and «ساخت #plan» builds the plan from the bar pack
 * (PLAN-3, D-839): the scenario's side and level, never Claude's own stop and target.
 */
export function ChatRow({ accountId, message, saving, instruments, onPlan, onSave }: {
  accountId: string
  message: AiMessage
  saving: boolean
  instruments: readonly Instrument[]
  onPlan?: ((seed: CardSeed) => void) | undefined
  onSave: () => void
}) {
  const words = useWords(AI_CHAT_WORDS)
  if (message.role === 'USER') {
    return <li className={styles.mine} dir="auto">{message.body}{message.image_count > 0 && <span className={styles.meta}> · {words.images(message.image_count)}</span>}</li>
  }
  const { text, scenario } = answerOf(message)
  // Offered only for a symbol this account defines: anything else the press could only refuse.
  const offer = scenario === null || definitionFor(instruments, scenario.symbol) === null ? null : { holds: 'SCENARIO' as const, symbol: scenario.symbol, scenario }
  return (
    <li className={styles.answer} data-ai-answer={message.outcome ?? ''}>
      <div dir="auto" className={styles.text}>{text}</div>
      {scenario !== null && <ScenarioRows scenario={scenario} />}
      {message.outcome === 'FAILED' && <span className={styles.meta}>{words.failed}</span>}
      {message.outcome === 'ANSWERED' && (
        <span className={styles.actions}>
          {message.saved_card_id === null
            ? <Button size="sm" variant="ghost" disabled={saving} onClick={onSave} data-ai-save>{words.saveAnalysis}</Button>
            : <span className={styles.meta} data-ai-saved>{words.saved}</span>}
          {offer !== null && onPlan !== undefined && <PlanOfferButtons accountId={accountId} source={{ message_id: message.id }} offer={offer} instruments={instruments} onPlan={onPlan} />}
        </span>
      )}
    </li>
  )
}
