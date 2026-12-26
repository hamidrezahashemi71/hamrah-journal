import type { PartsColumns } from './parts/targetTwo.ts'
import type { PlanDraft } from '../../../../../shared/schemas/plan-draft.ts'
import type { Direction, RiskDraft } from '../../risk/types.ts'

/**
 * **The plan on screen, as the gate rows read it** (PLAN-2 item 3). Pure. What the boxes hold now — a price that is
 * not a positive integer (an empty box, a zero) is no price, as the card would save it. Nothing here is saved.
 */
export function planDraftOf({ accountId, cardId, day, symbol, direction, draft, setupId, parts }: {
  accountId: string
  cardId: string | undefined
  day: string
  symbol: string | null
  direction: Direction | null
  draft: RiskDraft
  setupId: string | null
  /** The second target and the first half, as a save would send them (PLAN-PARTS-2). */
  parts: PartsColumns
}): PlanDraft {
  const positive = (value: number | null): number | null => (value !== null && Number.isInteger(value) && value > 0 ? value : null)
  return {
    account_id: accountId, card_id: cardId ?? null, day, symbol, direction,
    entry_price_scaled: positive(draft.entryScaled), stop_price_scaled: positive(draft.stopScaled),
    target_price_scaled: positive(draft.targetScaled), volume_lots_hundredths: positive(draft.volumeLotsHundredths),
    setup_id: setupId,
    target2_price_scaled: positive(parts.target2_price_scaled), part1_lots_hundredths: positive(parts.part1_lots_hundredths),
  }
}
