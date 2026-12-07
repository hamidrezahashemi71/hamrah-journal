import type { SearchAnswer } from '../../../shared/schemas/search.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **The search's one read** (SEARCH-1 commit 2's route, D-1175): `GET /api/search/accounts/:id?q=…`. `day` is sent only
 * under the simulator's date veil — the played day, so only its cards and review are read (D6); his journal never sends
 * it. Read-only: nothing is announced, nothing written.
 */
export async function readSearch(accountId: string, q: string, day: string | null, signal: AbortSignal): Promise<SearchAnswer> {
  const query = day === null ? { q } : { q, day }
  return unwrap<SearchAnswer>(await api.api.search.accounts[':id'].$get({ param: { id: accountId }, query }, { init: { signal } }))
}
