import { hc } from 'hono/client'

import type { StatsAppType } from '../../../server/http/stats-routes.ts'
import type { TypedRiskAppType } from '../../../server/http/typed-risk-routes.ts'
import type { Completion } from '../../../shared/schemas/completion.ts'
import type { TypedRiskAnswer, TypedRiskInput } from '../../../shared/schemas/typed-risk.ts'
import { announceDayChanged } from '../../app/dayChanged.ts'
import { unwrap } from '../../app/useResource.ts'

/**
 * «تکمیل داده‌ها»'s read (PLAYS-1B item 1, D-996) — a GET, re-read on the range and on every announced write. The press is
 * PLAY-1A's own write (`plays/api.ts` `tagPlays`, with `with_plan`), which announces itself.
 */
const stats = hc<StatsAppType>('/api/stats')

export async function readCompletion(accountId: string, from: string, to: string, signal: AbortSignal): Promise<Completion> {
  return unwrap<Completion>(await stats.accounts[':id'].completion.$get({ param: { id: accountId }, query: { from, to } }, { init: { signal } }))
}

/**
 * **A risk typed afterwards, and its undo** (PLAYS-1C, D-1002) — writes, sent only on his press; each re-reads every day
 * view after it (`announceDayChanged`), so the row, «آمار»'s line and the export read it at once.
 */
const typedRisk = hc<TypedRiskAppType>('/api')

export async function typeRisk(accountId: string, input: TypedRiskInput): Promise<TypedRiskAnswer> {
  const answer = await unwrap<TypedRiskAnswer>(await typedRisk.completion.accounts[':id']['typed-risk'].$post({ param: { id: accountId }, json: input }))
  announceDayChanged()
  return answer
}

export async function untypeRisk(accountId: string, cardId: string): Promise<TypedRiskAnswer> {
  const answer = await unwrap<TypedRiskAnswer>(await typedRisk.completion.accounts[':id']['typed-risk'][':cardId'].$delete({ param: { id: accountId, cardId } }))
  announceDayChanged()
  return answer
}
