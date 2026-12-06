import { z } from 'zod'

import { BrokerClockOffsetSchema } from './broker-clock-offset.ts'
import { IdSchema } from './primitives.ts'

/**
 * **The account's broker clock now — what the day's clock draws from** (CLOCK-1 C1, D-1166), one field of the
 * clock-notice answer (`GET /api/accounts/:id/clock-notice`). Read on the server by `accountClockOf`, by the same
 * expression `accountBrokerDay` and `dayEdgeOf` read the offset with — the login's last STORED measurement:
 *
 * - `no-login` — the account is bound to no login: there is no broker clock to read;
 * - `unmeasured` — bound, but no measurement of THAT login is kept (a measurement of another login never stands in);
 * - `stored` — the offset of the login's latest broker day (`clockBasis(...).storedFrom`) and that day. Named `stored`,
 *   not "measured now": it is the last measurement kept, and the page says on the face when its day is not today's.
 *
 * `account_id` on every state, so a page that switched accounts never draws the previous account's clock. Parsed on
 * the page: an answer that does not parse is an unread clock, never a clock drawn from a guess.
 */
const { broker_day, offset_minutes } = BrokerClockOffsetSchema.shape

export const BrokerClockNowSchema = z.discriminatedUnion('state', [
  z.strictObject({ account_id: IdSchema, state: z.literal('no-login') }),
  z.strictObject({ account_id: IdSchema, state: z.literal('unmeasured'), broker: z.string().min(1) }),
  z.strictObject({ account_id: IdSchema, state: z.literal('stored'), broker: z.string().min(1), offset_minutes, measured_day: broker_day }),
])

export type BrokerClockNow = z.infer<typeof BrokerClockNowSchema>
