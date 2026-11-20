import { hc } from 'hono/client'

import type { ExecutorAppType } from '../../../server/http/executor-routes.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * **The one read «افزونه‌ها» makes** (MOD-1, D-1058): the executor EA's last heartbeat for the account's login, from the
 * route Settings → «حساب» already reads (`GET /api/executor/accounts/:id`) — typed from that route (D-007), so no new
 * route and nothing of the executor's own client is imported here. Read on open; never on a timer.
 */
const executor = hc<ExecutorAppType>('/api/executor')

interface ExecutorAccountAnswer {
  readonly login: number | null
  readonly heartbeat: { readonly version: string } | null
}

export async function readExecutorVersion(accountId: string, signal: AbortSignal): Promise<{ readonly login: number | null; readonly version: string | null }> {
  const answer = await unwrap<ExecutorAccountAnswer>(await executor.accounts[':id'].$get({ param: { id: accountId } }, { init: { signal } }))
  return { login: answer.login, version: answer.heartbeat?.version ?? null }
}
