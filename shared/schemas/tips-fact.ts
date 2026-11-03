import { z } from 'zod'

import { LessonSlotSchema, TipReasonSchema } from '../lessons/triggers.ts'
import { IsoInstantSchema } from './primitives.ts'

/**
 * **v13's `tips`** (MENTOR-1B, spec §5's «نکته‌های امروز» "frozen with the snapshot"): the tips shown on the review's day
 * on its account, in the order shown — his lesson's words and mentor as they read then, why it was shown, where, and
 * what he answered. Null when it was not read — never read as none. **Not an edit of the day** (`factsDiffer`): a tip
 * shown or answered after the review never marks it changed; the snapshot taken again freezes them as they are then.
 */
export const TipFactSchema = z.strictObject({
  text_fa: z.string(),
  mentor: z.string(),
  reason: TipReasonSchema,
  slot: LessonSlotSchema,
  shown_at: IsoInstantSchema,
  response: z.enum(['USEFUL', 'NOT_NOW']).nullable(),
})

export const TipsFactSchema = z.array(TipFactSchema).nullable()

export type TipFact = z.infer<typeof TipFactSchema>
export type TipsFact = z.infer<typeof TipsFactSchema>
