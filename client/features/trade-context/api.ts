import { hc } from 'hono/client'

import type { TradeContextAppType } from '../../../server/http/trade-context-routes.ts'
import type { ContextAnswers, TradeContextRow } from '../../../shared/schemas/trade-context.ts'
import { announced } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * A #trade's five context answers, through a typed client of their route alone (SMB7-B, D-935). One POST, sent only by
 * his fifth answer or his «رد کردن» — never on load, so a page that shows the offer still sends nothing but GETs.
 */
const api = hc<TradeContextAppType>('/api')

/** `ALREADY`: the trade had its five — the first stand, nothing was written (another tab, a press twice). */
export type ContextOutcome = 'RECORDED' | 'ALREADY'

/** The five, once — announced either way, so the card re-reads and draws the line the journal holds. */
export async function submitContext(cardId: string, answers: ContextAnswers): Promise<ContextOutcome> {
  return announced((async (): Promise<ContextOutcome> => {
    const response = await api.cards[':id'].context.$post({ param: { id: cardId }, json: answers })
    if (response.status === 409) return 'ALREADY'
    await unwrap<TradeContextRow>(response)
    return 'RECORDED'
  })())
}
