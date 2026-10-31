import { hc } from 'hono/client'

import type { Card } from '../../../shared/schemas/card.ts'
import type { MissedVerdict } from '../../../server/http/missed-verdict.ts'
import type { TerminalAppType } from '../../../server/http/terminal.ts'
import { api } from '../../app/rpc.ts'
import { unwrap } from '../../app/useResource.ts'
import { announced } from '../../app/dayChanged.ts'

/**
 * «از دست رفت» and its undo — journal writes (`plans.ts`) — and the verdict, read from MetaTrader's bars by the terminal's
 * own route (`missed-verdict.ts`, D-241). A refusal comes back as the server's own sentence, thrown, for the control to show.
 */
const terminal = hc<TerminalAppType>('/api/terminal')

export async function markMissed(cardId: string): Promise<Card> {
  return announced(unwrap<Card>(await api.api.cards[':id'].missed.$post({ param: { id: cardId } })))
}

export async function unmarkMissed(cardId: string): Promise<Card> {
  return announced(unwrap<Card>(await api.api.cards[':id'].missed.$delete({ param: { id: cardId } })))
}

export async function readVerdict(cardId: string): Promise<MissedVerdict> {
  return unwrap<MissedVerdict>(await terminal['missed-verdict'][':id'].$post({ param: { id: cardId } }))
}
