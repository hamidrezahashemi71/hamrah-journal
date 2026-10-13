import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'

/**
 * **Where one plan stands among its either/or alternatives** (PLAN-1) — pure, derived on every render from the
 * account's groups as the server read them. Nothing here is stored, and nothing here is a status: "not taken" is the
 * sentence for *this plan is still open and one of its alternatives was filled*, and stops being true the moment
 * either half does (the trade is deleted; the plan is withdrawn, or its order ends).
 */

/** The other plans of this plan's group, in the order he wrote them. Empty for a plan that stands alone. */
export function alternativesOf(members: readonly ScenarioMember[], planId: string): ScenarioMember[] {
  const own = members.find((member) => member.id === planId)
  return own === undefined ? [] : members.filter((member) => member.group_id === own.group_id && member.id !== planId)
}

/**
 * **Not taken — the other scenario was filled.** This plan is still open, and a trade was recorded from one of its
 * alternatives. Its pending order, if he placed one, may still be working in MetaTrader — which is why the card then
 * reminds him to delete it there. The journal never does (SPEC §2, advisory-only).
 */
export function isNotTaken(members: readonly ScenarioMember[], planId: string): boolean {
  const own = members.find((member) => member.id === planId)
  return own?.state === 'open' && alternativesOf(members, planId).some((member) => member.state === 'filled')
}

/**
 * Which plan the form's "either/or with" box opens on: the first alternative he wrote, or none. One is enough to name
 * the group — joining any member joins them all (`scenario-group.ts`).
 */
export function alternativeShown(members: readonly ScenarioMember[], planId: string | undefined): string {
  return planId === undefined ? '' : (alternativesOf(members, planId)[0]?.id ?? '')
}
