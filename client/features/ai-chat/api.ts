import { hc } from 'hono/client'

import { AI_KEY_WRITE_FAILED, type AiKeyInput, type AiKeyStatus } from '../../../shared/ai/key.ts'
import type { AiQuestion, AiStreamEvent, AiToday, EveningOutcome, MorningOutcome } from '../../../shared/ai/wire.ts'
import { revisionOf } from '../../../shared/card-revisions/header.ts'
import type { AiRules } from '../../../shared/schemas/ai-settings.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { GuardSettings } from '../../../shared/schemas/guard-settings.ts'
import type { AiAppType } from '../../../server/http/ai-routes.ts'
import type { LiveAppType } from '../../../server/http/live-routes.ts'
import { unwrap } from '../../app/useResource.ts'
import type { KeySaveOutcome } from './settings/key-save.ts'
import { createSseReader } from './sse.ts'
import { announceDayChanged, announced } from '../../app/dayChanged.ts'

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

/** The key, sent once. Never throws: each way of not saving is its own outcome (AI-1B item 00, D-804). */
export async function saveAiKey(input: AiKeyInput): Promise<KeySaveOutcome> {
  let response: Response
  try {
    response = await ai.key.$put({ json: input })
  } catch {
    return { state: 'unreachable' }
  }
  if (response.ok) {
    announceDayChanged()
    return { state: 'saved', status: (await response.json()) as AiKeyStatus }
  }
  const body: unknown = await response.json().catch(() => null)
  const secrets = typeof body === 'object' && body !== null && 'error' in body && body.error === AI_KEY_WRITE_FAILED
  return secrets ? { state: 'secrets' } : { state: 'server', code: response.status }
}

/** The commit the running server loaded (`/api/health`, D-308) — null when it names none or the read fails. */
export async function readServerCommit(signal: AbortSignal): Promise<string | null> {
  try {
    const body: unknown = await (await fetch('/api/health', { signal })).json()
    return typeof body === 'object' && body !== null && 'commit' in body && typeof body.commit === 'string' ? body.commit : null
  } catch {
    return null
  }
}

export async function saveAiRules(accountId: string, rules: AiRules): Promise<GuardSettings> {
  return announced(unwrap<GuardSettings>(await live.accounts[':id']['ai-rules'].$put({ param: { id: accountId }, json: rules })))
}

/** «کارت صبح» on his press (AI-1B): the card, or the one line saying why there is none. */
export async function makeMorningCard(accountId: string): Promise<MorningOutcome> {
  return announced(unwrap<MorningOutcome>(await ai.accounts[':id'].morning.$post({ param: { id: accountId } })))
}

/** «پیش‌نویس مرور» (AI-1C): the draft kept in today's thread, or the one line saying why there is none. */
export async function makeEveningDraft(accountId: string): Promise<EveningOutcome> {
  return announced(unwrap<EveningOutcome>(await ai.accounts[':id'].evening.$post({ param: { id: accountId } })))
}

/** «ذخیره به‌عنوان #analysis»: the card, and the revision his screenshots join (D-604). */
export async function saveAnswerAsAnalysis(messageId: string): Promise<{ card: Card; revision: number | null }> {
  const response = await ai.messages[':id']['save-analysis'].$post({ param: { id: messageId } })
  announceDayChanged()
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
