import { z } from 'zod'

import { AI_IMAGES_MAX, type AiMessage } from '../schemas/ai-thread.ts'
import type { Card } from '../schemas/card.ts'
import type { AiClosedReason, AiVerdict } from './gate.ts'
import type { AiKeyStatus } from './key.ts'
import { EVENING_MARK, type EveningDraft } from './evening.ts'
import { MORNING_MARK } from './morning.ts'
import { QUALITY_MARK } from './quality.ts'

/**
 * **What «گفت‌وگو»'s box and the server say to each other** (AI-1A, D-798). One file both sides import, so the box can
 * never read a field the server stopped sending.
 */
export const AI_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
/** The API's own limit on one image, 5 MB, as base64 characters. */
export const AI_IMAGE_BASE64_MAX = Math.ceil((5 * 1024 * 1024) / 3) * 4
export const AI_QUESTION_MAX = 4000

export const AiQuestionSchema = z.strictObject({
  // The morning card's and the evening draft's marks are the server's alone (D-807, D-827): a question he types never begins with one.
  text: z.string().trim().min(1).max(AI_QUESTION_MAX).refine((text) => !text.startsWith(MORNING_MARK) && !text.startsWith(EVENING_MARK) && !text.startsWith(QUALITY_MARK), { message: 'a mark of the server’s is not a question' }),
  images: z
    .array(z.strictObject({ media_type: z.enum(AI_IMAGE_TYPES), base64: z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/).max(AI_IMAGE_BASE64_MAX) }))
    .max(AI_IMAGES_MAX),
})
export type AiQuestion = z.infer<typeof AiQuestionSchema>

export interface AiMeter {
  readonly used: number
  readonly budget: number
}

/** The box's whole state for today, read on open and after each answer. */
export interface AiToday {
  readonly day: string | null
  readonly verdict: AiVerdict
  readonly meter: AiMeter
  readonly key: AiKeyStatus
  readonly thread: readonly AiMessage[]
  /** Why today's morning card was not made, the last time it was asked for — his one line; null when nothing to say. */
  readonly morning: MorningRefusal | null
  /** Whether today is ended with «پایان روز» — the evening draft is asked for only then, the gates on or off (AI-1C). */
  readonly dayEnded: boolean
  /** Why today's evening draft was not made, the last time it was asked for; null when nothing to say. */
  readonly evening: EveningRefusal | null
}

/**
 * **Why a morning card was not made** (AI-1B, D-805…D-807): the gate's reasons and AI-1A's refusals, then its own —
 * not the MORNING gate, no login or clock, no symbol to name, the bars not read, a budget the answer would not fit in
 * whole, a figure not in the pack (`figure` names it), an answer with no readable block, no «Claude» source to sign.
 */
export type MorningReason =
  | AiRefusal | 'KEY' | 'CREDIT' | 'OTHER'
  | 'NOT_MORNING' | 'NO_LOGIN' | 'NO_SYMBOL' | 'NO_BARS' | 'BUDGET_SHORT' | 'INVENTED' | 'UNREADABLE' | 'NO_SOURCE'

export interface MorningRefusal {
  readonly reason: MorningReason
  readonly figure: string | null
}

/**
 * **Why an evening draft was not made** (AI-1C, D-827): the gate's reasons and AI-1A's refusals, then its own — the
 * day not ended with «پایان روز», a gate other than EVENING open (the ALERT window), a day with no card, a budget the
 * answer would not fit in whole, a figure not in the export (`figure` names it), a ref the pack has not, no readable block.
 */
export type EveningReason =
  | AiRefusal | 'KEY' | 'CREDIT' | 'OTHER'
  | 'NOT_ENDED' | 'NOT_EVENING' | 'NO_CARDS' | 'BUDGET_SHORT' | 'INVENTED' | 'REFS' | 'UNREADABLE'

export interface EveningRefusal {
  readonly reason: EveningReason
  readonly figure: string | null
}

export type EveningOutcome =
  | { readonly state: 'made'; readonly draft: EveningDraft }
  | { readonly state: 'refused'; readonly refusal: EveningRefusal }

export type MorningOutcome =
  | { readonly state: 'made'; readonly card: Card }
  | { readonly state: 'refused'; readonly refusal: MorningRefusal }

/**
 * Why a question was refused before any call — nothing is spent and nothing is written: a closed gate, another
 * question still being answered, an account whose broker day cannot be placed, or no "Claude" source to save under.
 * `UNKNOWN_REF` (NOTE-1B, D-975): a `#N-7K3QM` in it names no card of this account — the send is held, never guessed.
 */
export type AiRefusal = AiClosedReason | 'BUSY' | 'NO_DAY' | 'UNKNOWN_REF'

/** The stream's events, in order: pieces of the answer, then exactly one `done` or `refused` (with the refs it could not find). */
export type AiStreamEvent =
  | { readonly type: 'delta'; readonly text: string }
  | { readonly type: 'done'; readonly message: AiMessage; readonly meter: AiMeter; readonly failure: 'KEY' | 'CREDIT' | 'OTHER' | null }
  | { readonly type: 'refused'; readonly reason: AiRefusal | 'KEY' | 'CREDIT' | 'OTHER'; readonly refs?: readonly string[] }
