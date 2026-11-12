import { awaitsTrigger } from '../../../shared/plan-trigger.ts'
import { DELETE_WINDOW_MS } from '../cards/deletion/deletionWindow.ts'

/**
 * **What the «ارسال» slot holds for an open plan** (UX-8 A2, D-978): «تریگر زد» on a plan made from a prep level and not
 * stamped; «ارسال» with the stamp's quiet line once he pressed it; «ارسال» alone on any other plan. Read off the card's
 * own `trigger_required` and `triggered_at` — written once and by his press — never off the link it was drawn from.
 */
export type TriggerSlot = 'awaiting' | 'triggered' | 'send'

export function triggerSlotOf(plan: { readonly trigger_required: 1 | null; readonly triggered_at: string | null }): TriggerSlot {
  if (awaitsTrigger(plan)) return 'awaiting'
  return plan.trigger_required === 1 ? 'triggered' : 'send'
}

/** The undo's window after the press: the deletion strip's fifteen seconds (P5), the same constant. */
export const TRIGGER_UNDO_MS = DELETE_WINDOW_MS

/** Whole seconds left, never below 0 — what the strip says. */
export const secondsLeft = (endsAt: number, now: number): number => Math.max(0, Math.ceil((endsAt - now) / 1000))
