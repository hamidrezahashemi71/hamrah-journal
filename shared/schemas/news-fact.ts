import { z } from 'zod'

import { IsoInstantSchema } from './primitives.ts'

/**
 * **The day's news in its facts** (WRAP-2, D-566; v3 of the day's facts, `day-facts.ts`) — moved out of that file whole,
 * unchanged, as `prop-fact.ts` and `entry-fact.ts` sit beside it, when v8 brought it to the line rule.
 */

/** A high-impact release of the day on the account's currencies, not set aside: its name, currency, and his time. */
export const NewsEventFactSchema = z.strictObject({ name: z.string().min(1).max(120), currency: z.string().regex(/^[A-Z]{3}$/), at: IsoInstantSchema })

/**
 * The day's news as the calendar read it when the snapshot was taken. `unknown` — no calendar covered the day — is
 * never said as "no news": `known` with no event is that.
 */
export const NewsFactSchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('unknown') }),
  z.strictObject({ state: z.literal('known'), events: z.array(NewsEventFactSchema) }),
])
export type NewsFact = z.infer<typeof NewsFactSchema>
