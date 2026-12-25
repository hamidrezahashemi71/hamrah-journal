import { z } from 'zod'

import { EntryTypeSchema } from '../schemas/entry-type.ts'
import { MISSED_PAYLOAD } from '../schemas/missed-facts.ts'
import { PLAN_CANCEL_PAYLOAD } from '../schemas/plan-cancel.ts'
import { PLAN_MARKS_PAYLOAD } from '../schemas/plan-marks.ts'
import { PLAN_PARTS_PAYLOAD } from '../schemas/plan-parts.ts'
import { GRADE_PAYLOAD, PLAN_BUILD_PAYLOAD } from '../schemas/plan-rules.ts'
import { PlanSourceSchema, TimeframeSchema } from '../schemas/primitives.ts'
import { SCENARIO_PAYLOAD } from '../schemas/scenario.ts'
import { SetupIdSchema } from '../schemas/setup.ts'
import { TicketSchema } from '../schemas/terminal.ts'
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
 * ## The two columns the fill added, day 18
 *
 * `plan_source` waited here since 11b with a column and a kind-conditional DDL CHECK already in place
 * (migration 0002), because that CHECK could not be added by `ALTER` later. This file said *"the
 * fill's own session adds the one line"*, and this is that session. `NULL` still means hand-written,
 * which is every plan written before today — and a later review cannot tell an intention he typed from
 * one the terminal supplied without it, and those are different evidence about his discipline.
 *
 * `mt5_ticket` is the other, and it arrives with `filledFromTerminal` below: a plan may be filled from
 * a pending order or from an open position, so it may carry an `ORDER:` or a `POSITION:` ticket. Never
 * a `DEAL:` — a deal is a finished thing, and a plan filled from a known outcome is prophecy written
 * after the fact (`PHASE2_MT5_FILL_SPEC.md` §11).
 *
 * ## What PLAN-1 added (0030)
 *
 * - `setup_id` — the setup he means to take it with, from the same list a `#trade` names. Until 0030 a setup was a
 *   trade's alone; the owner asked for it on the plan (2026-10-13), and `seedFrom` then carries it into the trade
 *   recorded from the plan with no edit there. The checklist, the adherence and the mistakes stay a trade's: they
 *   are answers about an execution.
 * - `scenario_group_id`, `scenario_label` — one read of the chart may yield two alternative plans of which only one
 *   will be taken ("sell high" / "buy pullback"). The group is the shared value, and there is no table behind it;
 *   the label is his own words. **Which group a plan is in is the server's to write** (`scenario-group.ts`): joining
 *   one may have to write the sibling too, so no form sends the id.
 * - `analysis_card_id` — the `#analysis` it was drawn from (`drawnFrom` below).
 *
 * ## What is still deliberately absent
 *
 * `from_plan_card_id` is absent, and permanently rather than for now: the link points from a
 * trade *to* a plan, so a plan never carries one.
 */
export const PlanPayloadSchema = z.strictObject({
  body: z.string(),
  /** A plan is drawn on a chart, and he asked for the timeframe explicitly. */
  timeframe: TimeframeSchema.nullable(),
  /** Where the numbers came from: a pending order, an open position, or `null` for hand-written. */
  plan_source: PlanSourceSchema.nullable().default(null),
  /** The order or position they were read off, with its namespace (D-233). `null` when hand-written. */
  mt5_ticket: TicketSchema.nullable().default(null),
  /** The setup he means to take it with — a row of `setups`, or null for a plan he has not tagged (0030). */
  setup_id: SetupIdSchema.nullable().default(null),
  /** The either/or group, his name for this alternative, and the `#analysis` it was drawn from (0030). */
  ...SCENARIO_PAYLOAD,
  /** How he means to get in (0043, G4) — the mechanism; the setup above stays the context. Null is not said. */
  entry_type: EntryTypeSchema.nullable().default(null),
  /** «از دست رفت» and what it would have done (0043, G5) — the missed route's alone (`missed-facts.ts`). */
  ...MISSED_PAYLOAD,
  /**
   * PLAN-3 (0051): his grade, and — on a plan «ساخت #plan» built — what each figure was derived from and the rules it is
   * to be executed by, written once with it (`plan-rules.ts`).
   */
  ...GRADE_PAYLOAD,
  ...PLAN_BUILD_PAYLOAD,
  /** UX-8 (0068, D-978): «تریگر زد» on a prep-born plan — its press's alone — and the form's automatic 1R target. */
  ...PLAN_MARKS_PAYLOAD,
  /** PLAN-CANCEL-1A (0079, D-1043): «لغو ساختاری» — the level, «چرا», and «ساعت انقضا» on the broker's clock (`plan-cancel.ts`). */
  ...PLAN_CANCEL_PAYLOAD,
  /** PLAN-PARTS-2 (0096, D-1235): a second target and the first half's lots — a plan's alone, so never in the shared position columns. */
  ...PLAN_PARTS_PAYLOAD,
  ...POSITION_COLUMNS,
})

export const planKind = {
  id: 'PLAN',
  hashtag: '#plan',
  refLetter: 'P',
  label: 'Plan',
  bodyLabel: 'notes',
  accent: 'kind-plan',
  schema: PlanPayloadSchema,
  /** A plan is drawn on a chart before it is taken, so it carries screenshots like the rest. */
  hasImages: true,
  entry: 'form',
  writing: 'form',
  /** A plan may hold a pending order's ticket, and a trade is recorded from it: one intention, one card. */
  copy: 'never',
  priceAlert: 'offered',
  reminder: 'none',
  lesson: 'none',
  madeUnder: 'none',
  duplicate: 'one-press',
  whilePaused: 'refused', // PAUSE-1 (D-1120): a pause shuts every way a plan is born
  moves: 'in-day',
  scenario: 'none',
  breakout: 'at-save',
  balanceTerms: [],
  pnlTerms: [],
  linkedFrom: null,
  settles: null,
  /** A plan is the commitment made from a chart read; two alternatives may come from one (PLAN-1). */
  drawnFrom: 'ANALYSIS',
  liveOf: null,
  annotated: 'none',
  contextAsk: 'none',
  /**
   * **A pending order and an open position, and those two only** (`PHASE2_MT5_FILL_SPEC.md` §11).
   *
   * Both are still commitments that can change — an order can be cancelled, a position closed — so the
   * warnings still measure a decision. A closed deal is never here: its outcome is known, every warning
   * would pass by construction, and filling a plan from it is writing history as prophecy.
   */
  filledFromTerminal: [
    { namespace: 'ORDER', side: 'opening' },
    { namespace: 'POSITION', side: 'opening' },
  ],
} as const satisfies CardKindDefinition

export type PlanPayload = z.infer<typeof PlanPayloadSchema>
