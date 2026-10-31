import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * The account's either/or groups (PLAN-1): every alternative, with what has become of it. Derived by the server on
 * every read, like the open plans — so "re-read after a write" is the whole of its invalidation (D-036).
 */
export async function readScenarios(accountId: string, signal: AbortSignal): Promise<ScenarioMember[]> {
  return unwrap<ScenarioMember[]>(await api.api.accounts[':id'].scenarios.$get({ param: { id: accountId } }, { init: { signal } }))
}

/**
 * "Either/or with this plan", or null to stand alone again. A refusal — not a plan, another account's, itself — comes
 * back as the server's own sentence, thrown, for the form to show.
 */
export async function setScenario(cardId: string, alternativeTo: string | null): Promise<ScenarioMember[]> {
  return announced(unwrap<ScenarioMember[]>(await api.api.cards[':id'].scenario.$put({ param: { id: cardId }, json: { alternative_to: alternativeTo } })))
}
