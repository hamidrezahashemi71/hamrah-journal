import { z } from 'zod'

import { IdSchema } from './primitives.ts'

/**
 * **An either/or group of `#plan` cards, and one plan's place in it** (PLAN-1, migration 0030).
 *
 * One read of the chart often yields two alternatives — "sell high" or "buy the pullback" — of which only one will be
 * taken. The group is **a value the alternatives share**, not a row of its own: nothing is known about a group that is
 * not known about its plans, so a table would hold an id and nothing else. Each rule below is one the table holds too,
 * under the name given (D-087).
 */

/** `scenario_group_is_an_id`: a UUID the server draws when the first two plans are joined. */
export const ScenarioGroupIdSchema = IdSchema

export const SCENARIO_LABEL_MAX = 60

/**
 * `scenario_label_is_a_line`: his own name for the alternative — one line of 1 to 60 characters, with no space at
 * either end (so a name of only spaces is no name), no NUL, and neither kind of line break.
 */
export const ScenarioLabelSchema = z.string().refine(
  (text) => {
    const characters = Array.from(text).length
    return characters >= 1 && characters <= SCENARIO_LABEL_MAX && !text.startsWith(' ') && !text.endsWith(' ')
      && !text.includes('\u0000') && !text.includes('\n') && !text.includes('\r')
  },
  `expected one line of 1 to ${String(SCENARIO_LABEL_MAX)} characters, with no space at either end`,
)

/** The three columns 0030 gave a `#plan`, in DDL order. In a file of their own because `card.ts` sits on the ~250 rule. */
export const SCENARIO_COLUMNS = ['scenario_group_id', 'scenario_label', 'analysis_card_id'] as const

/** As the row and a `#plan`'s payload both declare them: null on everything written before 0030 (D-074). */
export const SCENARIO_PAYLOAD = {
  /** The either/or group this plan is an alternative in; null for a plan that stands alone. Server-written. */
  scenario_group_id: ScenarioGroupIdSchema.nullable().default(null),
  /** His name for this alternative — "Sell high". */
  scenario_label: ScenarioLabelSchema.nullable().default(null),
  /** The `#analysis` this plan was drawn from (`drawnFrom`). `SET NULL` when that card is destroyed. */
  analysis_card_id: IdSchema.nullable().default(null),
}

/**
 * **What has become of one alternative** — derived on every read, never stored (`open-plans.ts` refuses a status
 * column for the reason D-003 gives): `filled` when a live trade was recorded from it, `closed` when it was withdrawn
 * or its order ended at the broker, `open` otherwise.
 */
export const ScenarioStateSchema = z.enum(['open', 'filled', 'closed'])
export type ScenarioState = z.infer<typeof ScenarioStateSchema>

/** One plan of a group, as its siblings' cards show it. */
export const ScenarioMemberSchema = z.strictObject({
  id: IdSchema,
  group_id: ScenarioGroupIdSchema,
  label: ScenarioLabelSchema.nullable(),
  day: z.string(),
  occurred_at: z.string(),
  state: ScenarioStateSchema,
  /** Whether it holds a MetaTrader ticket — a pending order that may still be there to delete. */
  ticketed: z.boolean(),
})
export type ScenarioMember = z.infer<typeof ScenarioMemberSchema>

/** What the scenario route is sent: the plan this one is an alternative to, or null to stand alone again. */
export const ScenarioInputSchema = z.strictObject({ alternative_to: IdSchema.nullable() })
export type ScenarioInput = z.infer<typeof ScenarioInputSchema>
