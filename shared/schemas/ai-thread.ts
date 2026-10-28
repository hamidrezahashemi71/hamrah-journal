import { z } from 'zod'

import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **«گفت‌وگو»'s day, as the tables hold it** (migration 0048, AI-1A, D-795…). One thread per account and broker day; its
 * messages his questions and Claude's answers in turn. Each rule below is one the table holds too, under the name given
 * (D-087).
 */

/** `ai_message_gate_is_known` — the time gate a question was asked under; ANY when he has the gates off (D-799). */
export const AI_GATES = ['MORNING', 'ALERT', 'EVENING', 'ANY'] as const
export const AiGateSchema = z.enum(AI_GATES)
export type AiGate = z.infer<typeof AiGateSchema>

export const AI_ROLES = ['USER', 'AI'] as const
export const AI_OUTCOMES = ['ANSWERED', 'FAILED'] as const

/** `ai_message_image_count_in_range` — the screenshots one question may carry. */
export const AI_IMAGES_MAX = 4
/** `ai_message_body_is_text`. */
export const AI_BODY_MAX = 40_000

export const AiThreadSchema = z.strictObject({
  id: IdSchema,
  account_id: IdSchema,
  broker_day: LocalDaySchema,
  created_at: IsoInstantSchema,
})
export type AiThread = z.infer<typeof AiThreadSchema>

const tokens = z.int().min(0)

/** `ai_message_role_has_its_facts`: his question has no model, tokens, outcome or card; Claude's answer has all but images. */
const roleHasItsFacts = (message: {
  role: string
  model: string | null
  input_tokens: number
  output_tokens: number
  outcome: string | null
  saved_card_id: string | null
  image_count: number
}): boolean =>
  message.role === 'USER'
    ? message.model === null && message.input_tokens === 0 && message.output_tokens === 0 && message.outcome === null && message.saved_card_id === null
    : message.model !== null && message.outcome !== null && message.image_count === 0

export const AiMessageSchema = z
  .strictObject({
    id: IdSchema,
    thread_id: IdSchema,
    seq: z.int().min(1),
    role: z.enum(AI_ROLES),
    body: z.string().max(AI_BODY_MAX),
    image_count: z.int().min(0).max(AI_IMAGES_MAX),
    gate: AiGateSchema,
    model: z.string().regex(/^claude-/).max(64).nullable(),
    input_tokens: tokens,
    output_tokens: tokens,
    outcome: z.enum(AI_OUTCOMES).nullable(),
    saved_card_id: IdSchema.nullable(),
    created_at: IsoInstantSchema,
  })
  .refine(roleHasItsFacts, { message: 'a question carries no model, tokens, outcome or card; an answer carries all but images', path: ['role'] })
export type AiMessage = z.infer<typeof AiMessageSchema>
