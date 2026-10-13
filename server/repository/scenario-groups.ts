import { SCENARIO_KIND_IDS } from '../../shared/card-kinds/link.ts'
import { ScenarioMemberSchema, type ScenarioMember } from '../../shared/schemas/scenario.ts'
import type { Db } from '../db/connection.ts'
import { scenarioWrites } from '../domain/scenario-group.ts'
import { visible } from './card-visibility.ts'
import { getCard, WriteRefused } from './cards.ts'

/**
 * All SQL for a plan's either/or group (PLAN-1, 0030) — `cards.scenario_group_id`, which nothing else writes
 * (`NEVER_UPDATED`). The rule is `scenario-group.ts`'s; this applies its writes in one transaction, so two plans are
 * never left half-joined, and reads the groups back with what has become of each alternative.
 */

export class ScenarioRefused extends WriteRefused {
  override name = 'ScenarioRefused'
}

const KIND_SLOTS = SCENARIO_KIND_IDS.map(() => '?').join(', ')

/**
 * **Every alternative of every group in the account**, with its state — derived here, never stored, by the same two
 * facts that make a plan open (`OPEN_PLANS_SQL`): `filled` when a live card was recorded from it, `closed` when a
 * closure holds it, `open` otherwise. Filled wins over closed: a plan whose order filled is not one he walked away
 * from. Live plans only — one he deleted is not an alternative he is still choosing between.
 *
 * In the order a day reads, so the siblings on a card are listed as he wrote them.
 */
export function listScenarioMembers(db: Db, accountId: string): ScenarioMember[] {
  const rows = db
    .prepare(
      `SELECT plan.id AS id, plan.scenario_group_id AS group_id, plan.scenario_label AS label, plan.day AS day,
              plan.occurred_at AS occurred_at, plan.mt5_ticket IS NOT NULL AS ticketed,
              EXISTS (SELECT 1 FROM cards AS recorded WHERE recorded.from_plan_card_id = plan.id AND ${visible('live', 'recorded')}) AS filled,
              EXISTS (SELECT 1 FROM plan_closures AS closure WHERE closure.card_id = plan.id) AS closed
         FROM cards AS plan
        WHERE plan.account_id = ? AND plan.scenario_group_id IS NOT NULL AND plan.kind IN (${KIND_SLOTS}) AND ${visible('live', 'plan')}
        ORDER BY unixepoch(plan.occurred_at, 'subsec'), plan.sort_index, plan.id`,
    )
    .all(accountId, ...SCENARIO_KIND_IDS) as { id: string; group_id: string; label: string | null; day: string; occurred_at: string; ticketed: number; filled: number; closed: number }[]
  return rows.map(({ filled, closed, ticketed, ...row }) =>
    ScenarioMemberSchema.parse({ ...row, ticketed: ticketed === 1, state: filled === 1 ? 'filled' : closed === 1 ? 'closed' : 'open' }),
  )
}

/**
 * **Make `planId` an alternative to `siblingId`, or — with null — let it stand alone again.** Both cards are read live
 * and judged by `scenarioWrites`; a refusal is its sentence. One transaction: the plan and its alternative take the
 * group together or neither does. `updated_at` moves on each card written, as on any edit of it.
 */
export function setScenario(db: Db, planId: string, siblingId: string | null, context: { newId: () => string; at: string }): ScenarioMember[] | null {
  return db.transaction((): ScenarioMember[] | null => {
    const plan = getCard(db, planId)
    if (plan === null) return null
    const decision = scenarioWrites(plan, siblingId, siblingId === null ? null : getCard(db, siblingId), context.newId)
    if (!decision.ok) throw new ScenarioRefused(decision.reason)

    const write = db.prepare(`UPDATE cards SET scenario_group_id = @scenario_group_id, updated_at = @at WHERE id = @id AND ${visible('live')}`)
    for (const one of decision.writes) write.run({ ...one, at: context.at })
    return listScenarioMembers(db, plan.account_id)
  })()
}
