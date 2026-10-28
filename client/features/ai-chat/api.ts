import { hc } from 'hono/client'

import type { AiKeyInput, AiKeyStatus } from '../../../shared/ai/key.ts'
import type { AiQuestion, AiStreamEvent, AiToday } from '../../../shared/ai/wire.ts'
import { revisionOf } from '../../../shared/card-revisions/header.ts'
import type { AiRules } from '../../../shared/schemas/ai-settings.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import type { AiAppType } from '../../../server/http/ai-routes.ts'
import type { LiveAppType } from '../../../server/http/live-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import { createSseReader } from './sse.ts'

/**
 * «گفت‌وگو» (AI-1A) — the box's calls. The page never holds the key: it sends it once, from Settings, and is told only
 * whether one is set, its last four and the days left (D-795).
 */
const ai = hc<AiAppType>('/api/ai')
const live = hc<LiveAppType>('/api/live')

export async function readAiToday(accountId: string, signal: AbortSignal): Promise<AiToday> {
  return unwrap<AiToday>(await ai.accounts[':id'].today.$get({ param: { id: accountId } }, { init: { signal } }))
}

export async function readAiKey(signal: AbortSignal): Promise<AiKeyStatus> {
  return unwrap<AiKeyStatus>(await ai.key.$get(undefined, { init: { signal } }))
}

export async function saveAiKey(input: AiKeyInput): Promise<AiKeyStatus> {
  return unwrap<AiKeyStatus>(await ai.key.$put({ json: input }))
}

export async function saveAiRules(accountId: string, rules: AiRules): Promise<GuardSettings> {
  return unwrap<GuardSettings>(await live.accounts[':id']['ai-rules'].$put({ param: { id: accountId }, json: rules }))
}

/** «ذخیره به‌عنوان #analysis»: the card, and the revision his screenshots join (D-604). */
export async function saveAnswerAsAnalysis(messageId: string): Promise<{ card: Card; revision: number | null }> {
  const response = await ai.messages[':id']['save-analysis'].$post({ param: { id: messageId } })
  return { card: await unwrap<Card>(response), revision: revisionOf(response.headers) }
}

/**
 * One question, its answer read as it streams: `onEvent` gets each event, the last `done` or `refused`. A plain fetch,
 * not the typed client, which reads no stream. A failure to reach the server at all is thrown — the text stays on
 * screen (UX rule 4).
 */
export async function askAi(accountId: string, question: AiQuestion, onEvent: (event: AiStreamEvent) => void): Promise<void> {
  const response = await fetch(`/api/ai/accounts/${encodeURIComponent(accountId)}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(question),
  })
  if (!response.ok || response.body === null) throw new Error(`the conversation answered ${String(response.status)}`)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  const events = createSseReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    for (const event of events.push(value)) onEvent(event)
  }
}
