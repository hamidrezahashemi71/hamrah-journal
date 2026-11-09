import type { AiKeyStatus } from './key.ts'
import type { AiGate } from '../schemas/ai-thread.ts'

/**
 * **When «گفت‌وگو» may be asked** (AI-1A; the owner's time gates, in code — HAMRAH_PROMPT_QUEUE "### AI-1", his inputs of
 * 2026-10-28; D-799). Pure: every fact arrives as an argument, the clock included. The server judges before every call
 * and refuses on a closed verdict without calling; the box reads the same verdict to say why it is shut.
 *
 * The order is the order of what must never happen:
 * 1. **The simulator** — no spend on a replayed day.
 * 2. **No key, or an expired one.**
 * 3. **A position open, or not known to be flat** — never a call while a position is open; the thread stays readable.
 *    "Unknown" is never "flat" (WAIT-1's rule): the guard not watching cannot say no position is open.
 * 4. **The day's budget spent** — a hard stop, no retry.
 * 5. **The time gates**, when he has them on (the default): ALERT for 10 minutes after an R24 fires on a #plan, one
 *    question; EVENING once the day is ended with «پایان روز»; MORNING before the allowed hours start — **and from the
 *    day's prep card until 10:30 broker, allowed hours or none** (PREP-1, his ruling R3, D-943: the morning check is
 *    stage 3 of his routine, after the machine's stage 1, and the account with no allowed hours is not shut out of it).
 *    Still by his press only: nothing here calls Claude, and the morning pass keeps its own window. Off: any time.
 */
export const ALERT_WINDOW_MS = 10 * 60_000

export type AiPosition = 'FLAT' | 'OPEN' | 'UNKNOWN'

export interface AiGateFacts {
  readonly sim: boolean
  readonly key: AiKeyStatus
  readonly position: AiPosition
  readonly used: number
  readonly budget: number
  readonly timeGates: 0 | 1
  /** His local minute of the day, 0…1439 — the allowed hours are his local times (R7). */
  readonly localMinute: number
  readonly allowedFromMinute: number | null
  readonly allowedToMinute: number | null
  readonly dayEnded: boolean
  /** Today's prep card exists and the broker clock is before 10:30, the first signal candle (PREP-1, `prepOpensMorning`). */
  readonly prepMorning: boolean
  /** The day's latest R24 fire on a #plan, and whether his one ALERT question has been asked since. */
  readonly alert: { readonly firedAtMs: number; readonly planCardId: string; readonly asked: boolean } | null
  readonly nowMs: number
}

export type AiClosedReason = 'SIM' | 'NO_KEY' | 'KEY_EXPIRED' | 'POSITION' | 'BUDGET' | 'NO_WINDOW' | 'OUTSIDE_GATES'

export type AiVerdict =
  | { readonly open: true; readonly gate: AiGate; readonly planCardId: string | null }
  | { readonly open: false; readonly reason: AiClosedReason }

/** Before the allowed hours begin — and, for a window across midnight, after the part of it that ends in the morning. */
function beforeTheWindow(minute: number, from: number, to: number | null): boolean {
  if (to === null || from <= to) return minute < from
  return minute >= to && minute < from
}

export function judgeAiGate(facts: AiGateFacts): AiVerdict {
  if (facts.sim) return { open: false, reason: 'SIM' }
  if (!facts.key.set) return { open: false, reason: 'NO_KEY' }
  if (facts.key.days_left < 0) return { open: false, reason: 'KEY_EXPIRED' }
  if (facts.position !== 'FLAT') return { open: false, reason: 'POSITION' }
  if (facts.used >= facts.budget) return { open: false, reason: 'BUDGET' }
  if (facts.timeGates === 0) return { open: true, gate: 'ANY', planCardId: null }

  const alert = facts.alert
  if (alert !== null && !alert.asked && facts.nowMs >= alert.firedAtMs && facts.nowMs < alert.firedAtMs + ALERT_WINDOW_MS) {
    return { open: true, gate: 'ALERT', planCardId: alert.planCardId }
  }
  if (facts.dayEnded) return { open: true, gate: 'EVENING', planCardId: null }
  if (facts.prepMorning) return { open: true, gate: 'MORNING', planCardId: null }
  if (facts.allowedFromMinute === null) return { open: false, reason: 'NO_WINDOW' }
  if (beforeTheWindow(facts.localMinute, facts.allowedFromMinute, facts.allowedToMinute)) return { open: true, gate: 'MORNING', planCardId: null }
  return { open: false, reason: 'OUTSIDE_GATES' }
}
