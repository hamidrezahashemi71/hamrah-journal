import { QUALITY_MARK } from '../../shared/ai/quality.ts'
import type { EveningReason } from '../../shared/ai/wire.ts'
import { brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { M1_SECONDS } from '../../shared/sp2l/bars.ts'
import { DETECT_TO_MINUTE } from '../../shared/sp2l/detect-window.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { judgeQualityAnswer } from '../domain/ai/quality-judge.ts'
import { qualityPack } from '../domain/ai/quality-pack.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { addQualityLabel } from '../repository/ai-quality-labels.ts'
import { addAiMessage, aiThreadFor } from '../repository/ai-threads.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { QUALITY_SYSTEM_PROMPT } from './contract.ts'
import type { EveningDeps } from './evening.ts'
import { qualityInput } from './quality-input.ts'
import { judge } from './service.ts'
import { streamedWhole } from './streamed.ts'

/**
 * **The blind quality call: one call after the evening draft, a label per signal and plan, or nothing** (SIG-A engine,
 * D-860; the owner's ruling of 2026-10-31). Run only by the evening pass, after the day's draft was tried — never on a
 * press. Stored, never shown, never alerted, never a weight or a grade. In order, each a refusal that spends nothing:
 *
 * 1. **The day ended with «پایان روز»**, and the gate open now in EVENING (or ANY) — SIM, the key, a position open or
 *    unknown, the spent budget are all the gate's, exactly as for the draft.
 * 2. **The session over**: not before 15:13 broker, when the detector's last signal is in (`DETECT_TO_MINUTE`).
 * 3. Something to label: the day's signals and plans not labelled yet (`quality-input.ts`), at most 40.
 * 4. **The call fits whole** in the day's budget, or does not run; the account's one lock, judged again under it.
 * 5. The mark written — the thread's silent record that the day's call was made — then the call, then the labels in one
 *    transaction with the answer; a refused answer is kept FAILED with its tokens, and no label.
 */
export const QUALITY_ANSWER_TOKENS = 1500

export type QualityReason = EveningReason | 'SESSION' | 'NO_CLOCK' | 'NOTHING'
export type QualityOutcome = { readonly state: 'labelled'; readonly labels: number } | { readonly state: 'refused'; readonly reason: QualityReason }

const refused = (reason: QualityReason): QualityOutcome => ({ state: 'refused', reason })

export async function makeQualityLabels(deps: EveningDeps, account: Account): Promise<QualityOutcome> {
  const at = deps.now()
  const day = headerCallDay(deps.db, account, at)
  if (day === null || account.mt5_account_number === null) return refused('NO_DAY')
  const offset = clockBasis(listOffsetsFor(deps.db, account.id, account.mt5_account_number), null)?.storedFrom?.offset_minutes
  if (offset === undefined) return refused('NO_CLOCK')
  const sessionEnd = Date.parse(`${day}T00:00:00Z`) / 1000 + DETECT_TO_MINUTE * M1_SECONDS
  const shut = (now: Date): QualityReason | null => {
    if (getDayEnd(deps.db, account.id, day) === null) return 'NOT_ENDED'
    if (brokerNowUnix(now, offset) < sessionEnd) return 'SESSION'
    const judged = judge(deps, account, now, day)
    if (!judged.verdict.open) return judged.verdict.reason
    return judged.verdict.gate === 'EVENING' || judged.verdict.gate === 'ANY' ? null : 'NOT_EVENING'
  }
  const closed = shut(at)
  if (closed !== null) return refused(closed)
  const stored = deps.keys.read()
  if (stored === null) return refused('NO_KEY')

  const pack = qualityPack(qualityInput(deps.db, account.id, day, offset))
  if (pack.items.length === 0) return refused('NOTHING')
  const model = getGuardSettings(deps.db, account.id).ai_model
  const request = { model, system: QUALITY_SYSTEM_PROMPT, turns: [{ role: 'user' as const, content: [{ type: 'text' as const, text: pack.text }] }] }
  const counted = await deps.client.countTokens(stored.key, request)
  if (!counted.ok) return refused(counted.failure)
  const fits = (used: number, budget: number): boolean => used + counted.tokens + QUALITY_ANSWER_TOKENS <= budget
  const meter = judge(deps, account, deps.now(), day).meter
  if (!fits(meter.used, meter.budget)) return refused('BUDGET_SHORT')
  if (deps.busy.has(account.id)) return refused('BUSY')

  deps.busy.add(account.id)
  try {
    const now = deps.now()
    const again = shut(now)
    if (again !== null) return refused(again)
    const fresh = judge(deps, account, now, day)
    if (!fits(fresh.meter.used, fresh.meter.budget)) return refused('BUDGET_SHORT')
    const gate = fresh.verdict.open ? fresh.verdict.gate : 'EVENING'
    const thread = deps.db.transaction(() => {
      const ofDay = aiThreadFor(deps.db, account.id, day, deps.newId, nowIsoWithOffset(now))
      addAiMessage(deps.db, { id: deps.newId(), thread_id: ofDay.id, role: 'USER', body: QUALITY_MARK, image_count: 0, gate, model: null, input_tokens: 0, output_tokens: 0, outcome: null, saved_card_id: null, created_at: nowIsoWithOffset(now) })
      return ofDay
    })()
    const result = await streamedWhole(deps.client, stored.key, { ...request, maxTokens: QUALITY_ANSWER_TOKENS }, counted.tokens)
    const verdict = result.ok ? judgeQualityAnswer(result.text, pack) : null
    const answeredAt = nowIsoWithOffset(deps.now())
    const row = {
      id: deps.newId(), thread_id: thread.id, role: 'AI' as const, body: result.text, image_count: 0, gate, model,
      input_tokens: result.inputTokens, output_tokens: result.outputTokens, outcome: verdict?.ok === true ? 'ANSWERED' as const : 'FAILED' as const,
      saved_card_id: null, created_at: answeredAt,
    }
    let kept = 0
    try {
      deps.db.transaction(() => {
        addAiMessage(deps.db, row)
        if (verdict?.ok !== true) return
        for (const label of verdict.labels) {
          const added = addQualityLabel(deps.db, {
            id: deps.newId(), account_id: account.id, broker_day: day, signal_id: label.signal_id, card_id: label.card_id, label: label.label, why: label.why,
            message_id: row.id, labelled_at: answeredAt,
          })
          if (added) kept += 1
        }
      })()
    } catch (cause: unknown) {
      // The tokens are spent whatever happens next: an answer that cannot be written is kept FAILED and empty (AI-1A N1).
      console.error(cause)
      addAiMessage(deps.db, { ...row, id: deps.newId(), body: '', outcome: 'FAILED' })
      return refused('OTHER')
    }
    if (!result.ok) return refused(result.failure)
    if (verdict === null || !verdict.ok) return refused(verdict === null ? 'UNREADABLE' : verdict.reason)
    return { state: 'labelled', labels: kept }
  } finally {
    deps.busy.delete(account.id)
  }
}
