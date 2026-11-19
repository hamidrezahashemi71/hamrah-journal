import { z } from 'zod'

import { IdSchema, IsoInstantSchema } from './primitives.ts'

/**
 * **«چه چیزی مرا وارد کرد؟» — what brought him in, asked once after the result** (HOUG-1 items 1 + 6 as amended by the
 * owner on 2026-11-19; migration 0076). Hougaard's trigger capture: on a trade of the main path, a trade never tagged, a
 * trade with no plan, or one whose plan was written within 15 minutes of the fill (`shared/after-result/asks.ts`), one
 * press names what made him enter. The order is the screen's (keys 1–6) and the card line's.
 *
 * **An answer's meaning is frozen with it** (0060's rule, D-935): rewording one so that an old row would mean something
 * else needs a value of its own — never a new word over an old answer.
 */
export const ENTRY_TRIGGERS = ['BOREDOM', 'RECOVER_LOSS', 'MISSED_MOVE', 'FEAR_GIVING_BACK', 'LONG_WAIT', 'CLEAR_SETUP'] as const
export const EntryTriggerSchema = z.enum(ENTRY_TRIGGERS)
export type EntryTrigger = z.infer<typeof EntryTriggerSchema>

/** What the dialog sends: the one answer, nothing else. */
export const EntryTriggerInputSchema = z.strictObject({ entry_trigger: EntryTriggerSchema })

/** **A row of `entry_triggers`** (0076) — the answer on the position's first leg, written once, with its moment. */
export const EntryTriggerRowSchema = z.strictObject({
  card_id: IdSchema,
  account_id: IdSchema,
  entry_trigger: EntryTriggerSchema,
  answered_at: IsoInstantSchema,
})
export type EntryTriggerRow = z.infer<typeof EntryTriggerRowSchema>
