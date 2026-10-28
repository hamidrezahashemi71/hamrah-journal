import { z } from 'zod'

const Count = z.int().nonnegative()

/**
 * **v12's `waiting`** (WAIT-1 item 4, D-790): «کارهای انتظار انجام‌شده: 3 (40 دقیقه)» — the waiting-list tasks done on
 * the review's day by his clock (the journal's and the account's own), and their planned minutes summed. Null when it
 * was not read — never read as none. GREEN-1's stamps are untouched by it.
 */
export const WaitingFactSchema = z.strictObject({ done_n: Count, minutes: Count }).nullable()
export type WaitingFact = z.infer<typeof WaitingFactSchema>
