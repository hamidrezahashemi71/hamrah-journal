import { hc } from 'hono/client'

import type { Reconciliation } from '../../../shared/reconcile/reconcile.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * The reconciliation badge's one read (day 23B-2) — on the terminal route, because it reaches MetaTrader (D-241).
 * Asked when a page loads and after every card write; never on a timer.
 */
const terminal = hc<TerminalAppType>('/api/terminal')

export async function readReconciliation(accountId: string, signal: AbortSignal): Promise<Reconciliation> {
  return unwrap<Reconciliation>(await terminal.reconciliation.$get({ query: { account: accountId } }, { init: { signal } }))
}
