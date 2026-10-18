import { hc } from 'hono/client'

import type { PositionAnswer } from '../../../shared/live-position.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * One open position of one account, as MetaTrader holds it now (FIELD-1B, D-579) — typed from the terminal route's
 * own type, as `calculator/quoteApi.ts` is. A read and nothing else: there is no write beside it to call.
 */
const terminal = hc<TerminalAppType>('/api/terminal')

export async function readPosition(accountId: string, ticket: string, signal: AbortSignal): Promise<PositionAnswer> {
  const number = ticket.replace(/^POSITION:/, '')
  return unwrap<PositionAnswer>(await terminal.position[':number'].$get({ param: { number }, query: { account: accountId } }, { init: { signal } }))
}
