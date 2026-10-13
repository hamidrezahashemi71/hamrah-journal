import { hc } from 'hono/client'

import type { QuoteAnswer } from '../../../shared/quote.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * MetaTrader's Bid and Ask for one symbol of one account (PLAN-1 item 5) — typed from the terminal route's own type,
 * as `terminal/definitionApi.ts` is (D-007, D-241). A read and nothing else: there is no write beside it to call.
 */
const terminal = hc<TerminalAppType>('/api/terminal')

export async function readQuote(accountId: string, symbol: string, signal: AbortSignal): Promise<QuoteAnswer> {
  return unwrap<QuoteAnswer>(await terminal.quote[':symbol'].$get({ param: { symbol }, query: { account: accountId } }, { init: { signal } }))
}
