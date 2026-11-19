import { z } from 'zod'

import { LessonSlotSchema, TipReasonSchema } from '../lessons/triggers.ts'
import { LESSON_RESPONSES, LessonPolaritySchema, LessonSourceKindSchema } from '../schemas/lesson.ts'
import { IdSchema, IsoInstantSchema, LocalDaySchema } from '../schemas/primitives.ts'
import { THEMES } from '../theme.ts'

/**
 * **What the tips' routes answer** (MENTOR-1B, `server/http/tip-routes.ts`) — one shown tip as the page draws it: the
 * impression, its lesson's words and source, and the card a moment of the day belongs to (`tipEventsOf`), so the page
 * places it under that #result without a column for it.
 */
export const TipResponseSchema = z.enum(LESSON_RESPONSES)

export const ShownTipSchema = z.strictObject({
  impression_id: IdSchema,
  lesson_id: IdSchema,
  text_fa: z.string(),
  mentor: z.string(),
  source_kind: LessonSourceKindSchema,
  polarity: LessonPolaritySchema,
  reason: TipReasonSchema,
  slot: LessonSlotSchema,
  shown_at: IsoInstantSchema,
  response: TipResponseSchema.nullable(),
  /** The #result a loss or a planned win was; null for every other moment. */
  card_id: IdSchema.nullable(),
})

/**
 * The day's tips as the page draws them: the tips' day (null — an account whose clock was never measured has none), its
 * tips, and whether a look would show one more now (`pending`) — the page then sends its one POST, and only then.
 */
export const TipsTodaySchema = z.strictObject({
  day: LocalDaySchema.nullable(),
  tips: z.array(ShownTipSchema),
  pending: z.boolean(),
})

export const TipAnswerInputSchema = z.strictObject({ response: TipResponseSchema })

/**
 * The page's presence, carried by its GET of the day as two hints: whether a dialog is open (an order being entered)
 * and the theme the window should wear (any of `shared/theme.ts`'s, D-1021) — the server's memory, never the journal.
 */
export const TipPresenceSchema = z.strictObject({ busy: z.boolean(), theme: z.enum(THEMES) })
export const TipPresenceQuerySchema = z.strictObject({ busy: z.enum(['0', '1']).optional(), theme: z.enum(THEMES).optional() })

/** «درس‌ها»'s counts (R3): this week's showings, and each lesson's own — descriptive only, no rate (SPEC §2). */
export const TipCountsSchema = z.strictObject({
  week: z.strictObject({ from: LocalDaySchema, shown: z.int().nonnegative(), useful: z.int().nonnegative(), not_now: z.int().nonnegative() }),
  lessons: z.record(IdSchema, z.strictObject({ shown: z.int().nonnegative(), useful: z.int().nonnegative() })),
  /** No tip was ever shown and T2 is not active — the one line that says why the journal is silent (R2). */
  waiting_for_first: z.boolean(),
})

export type ShownTip = z.infer<typeof ShownTipSchema>
export type TipsToday = z.infer<typeof TipsTodaySchema>
export type TipResponse = z.infer<typeof TipResponseSchema>
export type TipPresence = z.infer<typeof TipPresenceSchema>
export type TipCounts = z.infer<typeof TipCountsSchema>
