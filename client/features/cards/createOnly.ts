import type { UpdateCardInput } from '../../../shared/schemas/card-input.ts'
import { PLAN_WRITE_ONCE_COLUMNS } from '../../../shared/schemas/plan-rules.ts'
import type { CardWriteInput } from './kinds/types.ts'

/**
 * **What a form sends once, with the create** — the shadow signal a #plan was made from, a prep level's need of its trigger,
 * what «ساخت #plan» derived, and what a block of outside text said of itself. The strict patch knows none of them (`UpdateCardInputSchema`).
 */
export const CREATE_ONLY_KEYS = ['signal_id', 'outside', 'trigger_required', ...PLAN_WRITE_ONCE_COLUMNS] as const

/**
 * **The save again, of a card its own first press already wrote** (its pictures or its scenario then failed): the same input
 * without what that create stored. A named list, not "whatever the patch refuses": any other key the patch does not know is
 * still refused by the server, never dropped here in silence.
 */
export function retryInputOf(input: CardWriteInput): UpdateCardInput {
  const once: readonly string[] = CREATE_ONLY_KEYS
  return Object.fromEntries(Object.entries(input).filter(([key]) => !once.includes(key)))
}
