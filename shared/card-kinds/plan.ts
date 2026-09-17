import { z } from 'zod'

import { TimeframeSchema } from '../schemas/primitives.ts'
import { POSITION_COLUMNS } from './position.ts'
import type { CardKindDefinition } from './types.ts'

/**
 * The commitment, made **before** the fact: intended entry, stop, target and size.
 *
 * ## Why this is a fifth kind and not a flag on `#analysis`
 *
 * An analysis is a chart read; a plan is a commitment with numbers in it; a trade is what
 * happened. His own Telegram posts already tag `#ANALYSIS #PLAN` as two things
 * (`PHASE2_PLAN_CARD_SPEC.md` §2), and keeping them apart is what keeps `#analysis`'s schema
 * unconditional.
 *
 * ## Same columns as `#trade`, opposite meaning
 *
 * The position columns are spread from `position.ts` — one declaration shared with `#trade`, so
 * Part 2 §10's *"the schema must not drift between them"* is a property of the code rather than a
 * request. Intended here, actual there. That symmetry is the whole reason the later question —
 * *did I do what I said I would?* — can be asked at all.
 *
 * Part 5 states the difference, and it is **not** in this schema: it is in which fields each
 * kind's form renders as inputs. A plan is three prices and a percentage, and the app supplies the
 * size; a trade is four facts, and the app supplies the risk that was actually run.
 *
 * ## What is deliberately absent
 *
 * `plan_source` — where a plan came from, `NULL` for hand-written — has a column and a
 * kind-conditional DDL CHECK already (migration 0002), because that CHECK could not be added by
 * `ALTER` later. Nothing writes it until the MetaTrader fill, so it is not declared here: leaving
 * it out keeps Zod **stricter** than the DDL, which is the safe direction, and the fill's own
 * session adds the one line.
 *
 * `from_plan_card_id` is absent too, and permanently rather than for now: the link points from a
 * trade *to* a plan, so a plan never carries one. `index.test.ts` holds that as a registry rule —
 * a kind that is linked from never links — because a restore relies on it (see `linkedFrom`).
 */
export const PlanPayloadSchema = z.strictObject({
  body: z.string(),
  /** A plan is drawn on a chart, and he asked for the timeframe explicitly. */
  timeframe: TimeframeSchema.nullable(),
  ...POSITION_COLUMNS,
})

export const planKind = {
  id: 'PLAN',
  hashtag: '#plan',
  label: 'Plan',
  accent: 'kind-plan',
  schema: PlanPayloadSchema,
  /** A plan is drawn on a chart before it is taken, so it carries screenshots like the rest. */
  hasImages: true,
  affectsBalance: false,
  linkedFrom: null,
  settles: null,
} as const satisfies CardKindDefinition

export type PlanPayload = z.infer<typeof PlanPayloadSchema>
