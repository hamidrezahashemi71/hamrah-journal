import { EVENING_MARK, eveningDraftBody } from '../../shared/ai/evening.ts'
import type { EveningOutcome, EveningRefusal } from '../../shared/ai/wire.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import { judgeEveningAnswer } from '../domain/ai/evening-draft.ts'
import { eveningPack } from '../domain/ai/evening-pack.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { readDayExport } from '../http/day-export.ts'
import { addAiMessage, aiThreadFor } from '../repository/ai-threads.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { EVENING_SYSTEM_PROMPT } from './contract.ts'
import { setNote, type EveningNotes } from './morning-notes.ts'
import { judge, type AiDeps } from './service.ts'
import { streamedWhole } from './streamed.ts'

/**
 * **The evening draft: one call, a draft kept in the day's thread, or a one-line reason** (AI-1C, D-827). Auto after
 * «پایان روز» (`evening-pass.ts`), or on «پیش‌نویس مرور». Nothing is written into the review: the draft waits in the
 * thread until he opens the day's review, edits it and saves. In order, each a refusal that spends nothing until the call:
 *
 * 1. **The day ended with «پایان روز»** — read here, never inferred from the gate: with the gates off the gate answers
 *    ANY before it too. Never before «پایان روز».
 * 2. The gate, judged now — open, and EVENING (or ANY with the gates off). SIM, the key, a position open or unknown, the
 *    spent budget are all the gate's (AI-1A). An ALERT window open after the day end waits for the next tick.
 * 3. Today's export read — a day with no card has nothing to review.
 * 4. The input counted: **the call fits whole or does not run** (`used + input + EVENING_ANSWER_TOKENS ≤ budget`).
 * 5. One question at a time per account — the lock AI-1A's questions and the morning card take — and judged again under
 *    it (AI-1B M3): a position opened meanwhile, an answer spent meanwhile, the day end taken back.
 * 6. The mark written, the call made, the answer judged against the pack: the draft kept as the answer's body, or the
 *    answer kept FAILED with its tokens — what was spent is spent — and no draft.
 */
export const EVENING_ANSWER_TOKENS = 2000

export interface EveningDeps extends AiDeps {
  readonly busy: Set<string>
  readonly eveningNotes: EveningNotes
}

export async function makeEveningDraft(deps: EveningDeps, account: Account): Promise<EveningOutcome> {
  const at = deps.now()
  const day = headerCallDay(deps.db, account, at)
  if (day === null) return { state: 'refused', refusal: { reason: 'NO_DAY', figure: null } }
  const refuse = (refusal: EveningRefusal): EveningOutcome => {
    setNote(deps.eveningNotes, account.id, day, refusal)
    return { state: 'refused', refusal }
  }
  const shut = (now: Date): EveningRefusal | null => {
    if (getDayEnd(deps.db, account.id, day) === null) return { reason: 'NOT_ENDED', figure: null }
    const judged = judge(deps, account, now, day)
    if (!judged.verdict.open) return { reason: judged.verdict.reason, figure: null }
    return judged.verdict.gate === 'EVENING' || judged.verdict.gate === 'ANY' ? null : { reason: 'NOT_EVENING', figure: null }
  }
  const closed = shut(at)
  if (closed !== null) return refuse(closed)
  const stored = deps.keys.read()
  if (stored === null) return refuse({ reason: 'NO_KEY', figure: null })

  const read = readDayExport({ db: deps.db, calendar: deps.calendar, today: () => localDay(at) }, account, day)
  const dayEnd = getDayEnd(deps.db, account.id, day)
  if (read === null || dayEnd === null) return refuse({ reason: read === null ? 'NO_CARDS' : 'NOT_ENDED', figure: null })
  const pack = eveningPack({ export: read.markdown, facts: read.facts, endedAt: nowIsoWithOffset(new Date(dayEnd.ended_at)).slice(11, 16) })

  const model = getGuardSettings(deps.db, account.id).ai_model
  const request = { model, system: EVENING_SYSTEM_PROMPT, turns: [{ role: 'user' as const, content: [{ type: 'text' as const, text: pack.text }] }] }
  const counted = await deps.client.countTokens(stored.key, request)
  if (!counted.ok) return refuse({ reason: counted.failure, figure: null })
  const fits = (used: number, budget: number): boolean => used + counted.tokens + EVENING_ANSWER_TOKENS <= budget
  const meter = judge(deps, account, deps.now(), day).meter
  if (!fits(meter.used, meter.budget)) return refuse({ reason: 'BUDGET_SHORT', figure: null })
  if (deps.busy.has(account.id)) return refuse({ reason: 'BUSY', figure: null })

  deps.busy.add(account.id)
  try {
    // The read and the count took time: judged again under the lock, synchronously (AI-1B M3).
    const now = deps.now()
    const again = shut(now)
    if (again !== null) return refuse(again)
    const fresh = judge(deps, account, now, day)
    if (!fits(fresh.meter.used, fresh.meter.budget)) return refuse({ reason: 'BUDGET_SHORT', figure: null })
    const gate = fresh.verdict.open ? fresh.verdict.gate : 'EVENING'

    const thread = deps.db.transaction(() => {
      const ofDay = aiThreadFor(deps.db, account.id, day, deps.newId, nowIsoWithOffset(now))
      addAiMessage(deps.db, { id: deps.newId(), thread_id: ofDay.id, role: 'USER', body: EVENING_MARK, image_count: 0, gate, model: null, input_tokens: 0, output_tokens: 0, outcome: null, saved_card_id: null, created_at: nowIsoWithOffset(now) })
      return ofDay
    })()
    const result = await streamedWhole(deps.client, stored.key, { ...request, maxTokens: EVENING_ANSWER_TOKENS }, counted.tokens)
    const verdict = result.ok ? judgeEveningAnswer(result.text, pack) : null
    const kept = verdict?.ok === true
    const row = {
      id: deps.newId(), thread_id: thread.id, role: 'AI' as const, body: verdict?.ok === true ? eveningDraftBody(verdict.draft) : result.text, image_count: 0, gate, model,
      input_tokens: result.inputTokens, output_tokens: result.outputTokens, outcome: kept ? 'ANSWERED' as const : 'FAILED' as const,
      saved_card_id: null, created_at: nowIsoWithOffset(deps.now()),
    }
    try {
      addAiMessage(deps.db, row)
    } catch (cause: unknown) {
      // The tokens are spent whatever happens next: a row that cannot be written is kept FAILED and empty (AI-1A N1).
      console.error(cause)
      addAiMessage(deps.db, { ...row, id: deps.newId(), body: '', outcome: 'FAILED' })
      return refuse({ reason: 'OTHER', figure: null })
    }
    if (!result.ok) return refuse({ reason: result.failure, figure: null })
    if (verdict === null || !verdict.ok) return refuse(verdict === null ? { reason: 'UNREADABLE', figure: null } : { reason: verdict.reason, figure: verdict.reason === 'INVENTED' ? verdict.figure : null })
    setNote(deps.eveningNotes, account.id, day, null)
    deps.afterWrite?.()
    return { state: 'made', draft: verdict.draft }
  } finally {
    deps.busy.delete(account.id)
  }
}
