import type { Card } from '../../../shared/schemas/card.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * The plans in an account that no trade has been recorded from yet (Part 2 §9).
 *
 * Derived by the server with a join on every read (D-107) — there is no status here to keep in
 * step, so "refresh after a write" is the whole of cache invalidation, exactly as for the day (D-036).
 */
export async function readOpenPlans(accountId: string, signal: AbortSignal): Promise<Card[]> {
  return unwrap<Card[]>(
    await api.api.accounts[':id']['open-plans'].$get({ param: { id: accountId } }, { init: { signal } }),
  )
}
