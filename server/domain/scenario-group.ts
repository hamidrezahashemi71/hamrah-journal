import { holdsScenario } from '../../shared/card-kinds/link.ts'
import type { CardKindId } from '../../shared/card-kinds/types.ts'

/**
 * **Which either/or group a plan is in, and what must be written to put it there** (PLAN-1, 0030). Pure.
 *
 * A group is a value its plans share, so joining one is a decision about **two** rows: the plan takes the group its
 * alternative is already in, or — when that plan stands alone — both take a new one, together. Standing alone again
 * clears only this plan's own; the others keep theirs, and a group left with one plan is simply a plan with no
 * alternatives to show.
 *
 * What a CHECK cannot see is the other row: that it is a plan, of the same account, and still there. Each is refused
 * here in a sentence, the way `planLinkRefusal` refuses a link.
 */

/** Just enough of a card to judge it as an alternative. */
export interface ScenarioCard {
  readonly id: string
  readonly kind: CardKindId
  readonly account_id: string
  readonly scenario_group_id: string | null
}

export interface GroupWrite {
  readonly id: string
  readonly scenario_group_id: string | null
}

export type GroupDecision =
  | { readonly ok: true; readonly writes: readonly GroupWrite[] }
  | { readonly ok: false; readonly reason: string }

/**
 * The writes that make `plan` an alternative to `sibling` — or, with `sibling` null, make it stand alone.
 *
 * `siblingId` is what was asked for and `sibling` what was found (live cards only): asked for and not found is a
 * refusal, never a silent "stand alone". `newGroupId` is drawn only when a group has to be made.
 */
export function scenarioWrites(
  plan: ScenarioCard,
  siblingId: string | null,
  sibling: ScenarioCard | null,
  newGroupId: () => string,
): GroupDecision {
  if (!holdsScenario(plan.kind)) return { ok: false, reason: 'only a plan can be an alternative to another plan' }

  if (siblingId === null) {
    return { ok: true, writes: plan.scenario_group_id === null ? [] : [{ id: plan.id, scenario_group_id: null }] }
  }
  if (siblingId === plan.id) return { ok: false, reason: 'a plan cannot be an alternative to itself' }
  if (sibling === null) return { ok: false, reason: `the plan this one is an alternative to (${siblingId}) does not exist` }
  if (!holdsScenario(sibling.kind)) return { ok: false, reason: `${siblingId} is not a plan, and only a plan can be an alternative` }
  if (sibling.account_id !== plan.account_id) return { ok: false, reason: `the plan ${siblingId} belongs to a different account` }

  // Already together: nothing to write, and saying so twice changes nothing.
  if (sibling.scenario_group_id !== null && sibling.scenario_group_id === plan.scenario_group_id) return { ok: true, writes: [] }

  // The alternative's group is the one kept: it may already hold a third plan, and this one is the newcomer.
  if (sibling.scenario_group_id !== null) return { ok: true, writes: [{ id: plan.id, scenario_group_id: sibling.scenario_group_id }] }

  const group = plan.scenario_group_id ?? newGroupId()
  return {
    ok: true,
    writes: [
      ...(plan.scenario_group_id === null ? [{ id: plan.id, scenario_group_id: group }] : []),
      { id: sibling.id, scenario_group_id: group },
    ],
  }
}
