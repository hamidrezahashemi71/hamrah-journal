import { z } from 'zod'

import { IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **A high-impact release he marked «نادیده»** (`news_ignores`, migration 0032; 5L-D, D-550). Keyed by the release —
 * MetaTrader's `MqlCalendarValue.id` — so it holds for that day's release and never for the same event next month.
 */
export const NewsValueIdSchema = z.string().regex(/^[0-9]{1,20}$/, 'a calendar release id is digits')

export const NewsIgnoreSchema = z.strictObject({
  account_id: IdSchema,
  value_id: NewsValueIdSchema,
  broker_day: LocalDaySchema,
  created_at: IsoInstantSchema,
})

export type NewsIgnore = z.infer<typeof NewsIgnoreSchema>
