import { z } from 'zod'

import { BrokerAccountNumberSchema, IdSchema, IsoInstantSchema, LocalDaySchema } from './primitives.ts'

/**
 * **One measured broker offset, kept** (`broker_clock_offsets`, migration 0015; owner's ruling, day 23B-3).
 *
 * Every read that measures the broker's clock records it here — the offset, and the broker's own calendar day it was
 * measured on — so a deal can be placed with the offset valid on its date rather than today's (D-343's "Known"; the
 * +03:00 → +02:00 change expected on 2026-10-25). `noticed_at` is when he dismissed the one-time notice that the offset
 * changed (23B-4). The DDL holds the same rules by name; this is the row as the code reads it.
 */
export const BrokerClockOffsetSchema = z.strictObject({
  account_id: IdSchema,
  login: BrokerAccountNumberSchema,
  /** The BROKER's calendar day of the reading — the clock a deal's date is looked up on. */
  broker_day: LocalDaySchema,
  offset_minutes: z.int().min(-840).max(840).refine((minutes) => minutes % 15 === 0, 'a whole quarter of an hour'),
  measured_at: IsoInstantSchema,
  noticed_at: IsoInstantSchema.nullable(),
})

export type BrokerClockOffset = z.infer<typeof BrokerClockOffsetSchema>
