import { z } from 'zod'

import { FindingKeySchema } from './survive.ts'

const Count = z.int().nonnegative()

/**
 * **v11's `survive`** (SURVIVE-1, D-780): «فردا معامله می‌کنم؟» at each of the day's entries, counted from the state the
 * guard froze on each leg (`pyramid_legs.survive_state`, 0046) — and «قوانین: سازگار / N ناسازگاری» as Settings stood
 * when the review was taken.
 *
 * - `entries`: over the day's trades, the same cards `trades.rows` counts; `unrecorded_n` the ones no leg row holds a
 *   state for (a hand-typed trade, a leg seen before 0046) — counted apart, never as «بله».
 * - `rule_findings`: the open findings' keys, in the check's order — information (f) is no inconsistency and is not
 *   here. Null when they were not read. They are his settings, not his day: `factsDiffer` leaves them out, as it does
 *   `time` — a setting fixed tomorrow does not mark today's review changed.
 */
export const SurviveFactSchema = z.strictObject({
  entries: z.strictObject({ n: Count, yes_n: Count, at_risk_n: Count, no_n: Count, unknown_n: Count, unrecorded_n: Count }),
  rule_findings: z.array(FindingKeySchema).nullable(),
})
export type SurviveFact = z.infer<typeof SurviveFactSchema>
