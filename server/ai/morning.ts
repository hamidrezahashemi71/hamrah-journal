import { morningQuestion } from '../../shared/ai/morning.ts'
import type { MorningOutcome, MorningRefusal } from '../../shared/ai/wire.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { CreateCardInputSchema } from '../../shared/schemas/card-input.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { judgeMorningAnswer } from '../domain/ai/morning-card.ts'
import { morningPackText } from '../domain/ai/morning-pack.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { createCardNow } from '../http/card-write-routes.ts'
import { addAiMessage, aiThreadFor, markAiMessageSaved } from '../repository/ai-threads.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import type { AiResult } from './client.ts'
import { MORNING_SYSTEM_PROMPT } from './contract.ts'
import { readMorningPack } from './morning-bars.ts'
import { noteMorning, type MorningNotes } from './morning-notes.ts'
import { claudeSourceOf } from './save.ts'
import { judge, type AiDeps } from './service.ts'

/**
 * **The morning card: one call, one #analysis, or a one-line reason** (AI-1B, D-805…D-807). Auto at the first allowed
 * hour minus 30 minutes (`morning-pass.ts`), or on «کارت صبح». In order, each a refusal that spends nothing until the
 * call:
 *
 * 1. The gate, judged now — open, and MORNING (or ANY with the gates off). SIM, the key, a position open or unknown,
 *    the spent budget are all the gate's (AI-1A).
 * 2. The symbol: the account's latest #trade or #plan's, else its one instrument (owner's ruling, 2026-10-28).
 * 3. The bars read and the pack built — closed bars only (R4).
 * 4. The input counted: **the call fits whole or does not run** — `used + input + MORNING_ANSWER_TOKENS > budget` is
 *    refused. A morning card cut off by the meter would be no card at all.
 * 5. One question at a time per account: the lock AI-1A's questions take.
 * 6. The mark written, the call made, the answer judged against the pack: a card, or the answer kept FAILED with its
 *    tokens — what was spent is spent — and no card.
 */
export const MORNING_ANSWER_TOKENS = 2000

/** AI-1A's dependencies, with the bars, the one-question lock and the notes required: the routes and the pass share them. */
export interface MorningDeps extends AiDeps {
  readonly bars: BarsSource
  readonly busy: Set<string>
  readonly notes: MorningNotes
}

export async function makeMorningCard(deps: MorningDeps, account: Account): Promise<MorningOutcome> {
  const at = deps.now()
  const day = headerCallDay(deps.db, account, at)
  if (day === null) return { state: 'refused', refusal: { reason: 'NO_DAY', figure: null } }
  const refuse = (refusal: MorningRefusal): MorningOutcome => {
    noteMorning(deps.notes, account.id, day, refusal)
    return { state: 'refused', refusal }
  }
  const judged = judge(deps, account, at, day)
  if (!judged.verdict.open) return refuse({ reason: judged.verdict.reason, figure: null })
  const gate = judged.verdict.gate
  if (gate !== 'MORNING' && gate !== 'ANY') return refuse({ reason: 'NOT_MORNING', figure: null })
  const stored = deps.keys.read()
  if (stored === null) return refuse({ reason: 'NO_KEY', figure: null })

  const read = await readMorningPack(deps.db, deps.bars, account, at)
  if (!read.ok) return refuse({ reason: read.reason, figure: read.detail })
  const pack = read.pack

  const model = getGuardSettings(deps.db, account.id).ai_model
  const request = { model, system: MORNING_SYSTEM_PROMPT, turns: [{ role: 'user' as const, content: [{ type: 'text' as const, text: morningPackText(pack) }] }] }
  const counted = await deps.client.countTokens(stored.key, request)
  if (!counted.ok) return refuse({ reason: counted.failure, figure: null })
  if (judged.meter.used + counted.tokens + MORNING_ANSWER_TOKENS > judged.meter.budget) return refuse({ reason: 'BUDGET_SHORT', figure: null })
  if (deps.busy.has(account.id)) return refuse({ reason: 'BUSY', figure: null })

  deps.busy.add(account.id)
  try {
    // The bars and the count took time: judged again under the lock, synchronously — a question answered meanwhile is
    // in the meter now, a position opened meanwhile shuts the gate (`data-integrity-reviewer`, AI-1B M3).
    const fresh = judge(deps, account, deps.now(), day)
    if (!fresh.verdict.open) return refuse({ reason: fresh.verdict.reason, figure: null })
    if (fresh.verdict.gate !== 'MORNING' && fresh.verdict.gate !== 'ANY') return refuse({ reason: 'NOT_MORNING', figure: null })
    if (fresh.meter.used + counted.tokens + MORNING_ANSWER_TOKENS > fresh.meter.budget) return refuse({ reason: 'BUDGET_SHORT', figure: null })

    const thread = deps.db.transaction(() => {
      const ofDay = aiThreadFor(deps.db, account.id, day, deps.newId, nowIsoWithOffset(at))
      addAiMessage(deps.db, { id: deps.newId(), thread_id: ofDay.id, role: 'USER', body: morningQuestion(pack.symbol), image_count: 0, gate, model: null, input_tokens: 0, output_tokens: 0, outcome: null, saved_card_id: null, created_at: nowIsoWithOffset(at) })
      return ofDay
    })()
    const result = await streamed(deps, stored.key, { ...request, maxTokens: MORNING_ANSWER_TOKENS }, counted.tokens)
    const verdict = result.ok ? judgeMorningAnswer(result.text, pack) : null
    const row = {
      id: deps.newId(), thread_id: thread.id, role: 'AI' as const, body: result.text, image_count: 0, gate, model,
      input_tokens: result.inputTokens, output_tokens: result.outputTokens, outcome: verdict?.ok === true ? 'ANSWERED' as const : 'FAILED' as const,
      saved_card_id: null, created_at: nowIsoWithOffset(deps.now()),
    }
    /** The tokens are spent whatever happens next: a row that cannot be written is kept FAILED and empty (AI-1A N1). */
    const keepSpent = (cause: unknown): void => {
      console.error(cause)
      addAiMessage(deps.db, { ...row, id: deps.newId(), body: '', outcome: 'FAILED' })
    }
    if (verdict === null || !verdict.ok) {
      try {
        addAiMessage(deps.db, row)
      } catch (cause: unknown) {
        keepSpent(cause)
      }
      if (!result.ok) return refuse({ reason: result.failure, figure: null })
      return refuse(verdict === null || verdict.reason !== 'INVENTED' ? { reason: 'UNREADABLE', figure: null } : { reason: 'INVENTED', figure: verdict.figure })
    }
    const source = claudeSourceOf(deps.db)
    // The answer and its card in one transaction: a card is never written without the answer it came from, nor twice.
    // If any part throws, all of it rolls back — and the tokens are written again on their own, FAILED.
    let card
    try {
      card = deps.db.transaction(() => {
        const answer = addAiMessage(deps.db, row)
        if (source === undefined) return null
        const input = CreateCardInputSchema.parse({ account_id: account.id, kind: CARD_KINDS.ANALYSIS.id, day, body: verdict.body, timeframe: null, author: 'AI', author_source_id: source.id })
        const made = createCardNow(deps.db, input, nowIsoWithOffset(deps.now()), deps.now, deps.newId)
        markAiMessageSaved(deps.db, answer.id, made.id)
        return made
      })()
    } catch (cause: unknown) {
      keepSpent(cause)
      return refuse({ reason: 'OTHER', figure: null })
    }
    if (card === null) return refuse({ reason: 'NO_SOURCE', figure: null })
    noteMorning(deps.notes, account.id, day, null)
    deps.afterWrite?.()
    return { state: 'made', card }
  } finally {
    deps.busy.delete(account.id)
  }
}

/**
 * The call, never thrown: a client that throws instead of answering `ok: false` is charged as one that started and
 * never counted — the input it was asked with and its whole `max_tokens` (D-798's rule: over, never under).
 */
async function streamed(deps: MorningDeps, key: string, request: Parameters<MorningDeps['client']['stream']>[1], inputTokens: number): Promise<AiResult> {
  try {
    return await deps.client.stream(key, request, () => undefined)
  } catch (cause: unknown) {
    console.error(cause)
    return { ok: false, failure: 'OTHER', text: '', inputTokens, outputTokens: request.maxTokens }
  }
}
