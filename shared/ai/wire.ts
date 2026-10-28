import { z } from 'zod'

import { AI_IMAGES_MAX, type AiMessage } from '../schemas/ai-thread.ts'
import type { AiClosedReason, AiVerdict } from './gate.ts'
import type { AiKeyStatus } from './key.ts'

/**
 * **What «گفت‌وگو»'s box and the server say to each other** (AI-1A, D-798). One file both sides import, so the box can
 * never read a field the server stopped sending.
 */
export const AI_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const
/** The API's own limit on one image, 5 MB, as base64 characters. */
export const AI_IMAGE_BASE64_MAX = Math.ceil((5 * 1024 * 1024) / 3) * 4
export const AI_QUESTION_MAX = 4000

export const AiQuestionSchema = z.strictObject({
  text: z.string().trim().min(1).max(AI_QUESTION_MAX),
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
}

/**
 * Why a question was refused before any call — nothing is spent and nothing is written: a closed gate, another
 * question still being answered, an account whose broker day cannot be placed, or no "Claude" source to save under.
 */
export type AiRefusal = AiClosedReason | 'BUSY' | 'NO_DAY'

/** The stream's events, in order: pieces of the answer, then exactly one `done` or `refused`. */
export type AiStreamEvent =
  | { readonly type: 'delta'; readonly text: string }
  | { readonly type: 'done'; readonly message: AiMessage; readonly meter: AiMeter; readonly failure: 'KEY' | 'CREDIT' | 'OTHER' | null }
  | { readonly type: 'refused'; readonly reason: AiRefusal | 'KEY' | 'CREDIT' | 'OTHER' }
