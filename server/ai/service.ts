import { judgeAiGate, type AiVerdict } from '../../shared/ai/gate.ts'
import { daysLeft, type AiKeyStatus } from '../../shared/ai/key.ts'
import type { AiMeter, AiQuestion, AiStreamEvent, AiToday } from '../../shared/ai/wire.ts'
import { positionOf } from '../../shared/live-guard/position-of.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { AiMessage } from '../../shared/schemas/ai-thread.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { contextPack, type PackLive } from '../domain/ai/context-pack.ts'
import { isPlan } from '../domain/day-review/input.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import { readDayExport } from '../http/day-export.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import { addAiMessage, aiThreadFor, alertQuestionSince, getAiThread, listAiMessages, tokensUsed } from '../repository/ai-threads.ts'
import { getCard } from '../repository/cards.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { latestFiredCardAlert } from '../repository/price-alerts.ts'
import { prepMorningOf } from '../prep/morning.ts'
import type { AiBlock, AiClient, AiTurn } from './client.ts'
import { systemPromptFor } from './contract.ts'
import type { AiKeyStore } from './key-store.ts'
import { morningNoteOf, noteOf, type EveningNotes, type MorningNotes } from './morning-notes.ts'
import { resolveRefs } from './refs.ts'

/**
 * **«گفت‌وگو», server side** (AI-1A, D-795…D-802) — the only code that holds the key. Reads the gate's facts, builds the
 * day's context pack, asks Claude and keeps the day's conversation. The steps of a question, in order, each a refusal
 * that spends nothing until the call:
 *
 * 1. The gate, judged now (`judgeAiGate`) — closed is refused with its reason.
 * 2. One question at a time per account — a second while one is answered is refused (`BUSY`), so two can never spend
 *    the same budget room twice.
 * 3. The pack and the history, counted (free): `used + input ≥ budget` is refused (`BUDGET`), and the answer's
 *    `max_tokens` is the room left — one call cannot pass the day's budget by more than the counter's own error.
 * 4. His question written, the answer streamed, the answer written with the API's own token counts — a failed one too.
 *
 * The call finishes even if the page goes away: what was spent is in the meter either way.
 */
export const ANSWER_TOKENS_MAX = 4096

export interface AiDeps {
  readonly db: Db
  readonly now: () => Date
  readonly newId: () => string
  readonly keys: AiKeyStore
  readonly client: AiClient
  readonly status: () => GuardStatus
  /** The simulator's journal: the box is off, nothing is ever spent on a replayed day (D-803). */
  readonly sim: boolean
  readonly calendar?: CalendarSource | undefined
  /** The morning card's (AI-1B): MetaTrader's M1 bars; absent, no morning card is made. */
  readonly bars?: BarsSource | undefined
  /** The daily backup's hook, for the morning card the pass writes by itself — as the guard's own cards (5L-B). */
  readonly afterWrite?: (() => void) | undefined
  /** One question at a time per account — shared by «گفت‌وگو» and the morning card, so the two never spend at once. */
  readonly busy?: Set<string> | undefined
  /** The morning card's last refusal per account and day (`morning-notes.ts`), for the box's one line. */
  readonly notes?: MorningNotes | undefined
  /** The evening draft's last refusal per account and day (AI-1C), for the box's one line. */
  readonly eveningNotes?: EveningNotes | undefined
}

export function keyStatusOf(keys: AiKeyStore, today: string): AiKeyStatus {
  const stored = keys.read()
  return stored === null ? { set: false } : { set: true, last4: stored.key.slice(-4), expires_on: stored.expires_on, days_left: daysLeft(today, stored.expires_on) }
}

function liveOf(status: GuardStatus, accountId: string): PackLive | null {
  if (status.state !== 'watching' || status.account_id !== accountId) return null
  return { trades: status.trades, dayPnlMinor: status.day_pnl_minor, balanceAtDayStartMinor: status.balance_at_day_start_minor, budgetMinor: status.budget?.budget_minor ?? null }
}

interface Judged {
  readonly day: string
  readonly verdict: AiVerdict
  readonly meter: AiMeter
  readonly key: AiKeyStatus
  readonly alertPlan: { readonly plan: Card; readonly firedAt: string } | null
}

/** The gate's facts for this account at `at`, judged — the box's state, a question's first step and the morning card's. */
export function judge(deps: AiDeps, account: Account, at: Date, day: string): Judged {
  const settings = getGuardSettings(deps.db, account.id)
  const key = keyStatusOf(deps.keys, localDay(at))
  const meter = { used: tokensUsed(deps.db, account.id, day), budget: settings.ai_daily_budget_tokens }
  const fired = latestFiredCardAlert(deps.db, account.id)
  const plan = fired?.card_id === null || fired?.card_id === undefined ? null : getCard(deps.db, fired.card_id)
  const alertPlan = fired?.fired_at === null || fired?.fired_at === undefined || plan === null || !isPlan(plan) ? null : { plan, firedAt: fired.fired_at }
  const verdict = judgeAiGate({
    sim: deps.sim,
    key,
    position: positionOf(deps.status(), account.id),
    used: meter.used,
    budget: meter.budget,
    timeGates: settings.ai_time_gates,
    localMinute: at.getHours() * 60 + at.getMinutes(),
    allowedFromMinute: settings.allowed_from_minute,
    allowedToMinute: settings.allowed_to_minute,
    dayEnded: getDayEnd(deps.db, account.id, day) !== null,
    prepMorning: prepMorningOf(deps.db, account, at), // PREP-1, R3 (D-943)
    alert: alertPlan === null ? null : { firedAtMs: Date.parse(alertPlan.firedAt), planCardId: alertPlan.plan.id, asked: alertQuestionSince(deps.db, account.id, day, alertPlan.firedAt) },
    nowMs: at.getTime(),
  })
  return { day, verdict, meter, key, alertPlan }
}

/** The box's state for today — what it shows on open and after each answer. */
export function aiToday(deps: AiDeps, account: Account): AiToday {
  const at = deps.now()
  const day = headerCallDay(deps.db, account, at)
  if (day === null) return { day: null, verdict: { open: false, reason: 'OUTSIDE_GATES' }, meter: { used: 0, budget: getGuardSettings(deps.db, account.id).ai_daily_budget_tokens }, key: keyStatusOf(deps.keys, localDay(at)), thread: [], morning: null, dayEnded: false, evening: null }
  const judged = judge(deps, account, at, day)
  const thread = getAiThread(deps.db, account.id, day)
  return { day, verdict: judged.verdict, meter: judged.meter, key: judged.key, thread: thread === null ? [] : listAiMessages(deps.db, thread.id), morning: morningNoteOf(deps.notes, account.id, day),
    dayEnded: getDayEnd(deps.db, account.id, day) !== null, evening: noteOf(deps.eveningNotes, account.id, day) }
}

/** The day's earlier questions and answered answers, as turns. A failed answer is left out; its question stays. */
function historyOf(messages: readonly AiMessage[]): AiTurn[] {
  return messages.flatMap((message): AiTurn[] =>
    message.role === 'USER' ? [{ role: 'user', content: [{ type: 'text', text: message.body }] }] : message.outcome === 'ANSWERED' ? [{ role: 'assistant', content: [{ type: 'text', text: message.body }] }] : [])
}

function packOf(deps: AiDeps, account: Account, at: Date, judged: Judged & { verdict: { open: true } }): string {
  const settings = getGuardSettings(deps.db, account.id)
  const read = readDayExport({ db: deps.db, calendar: deps.calendar, today: () => localDay(at) }, account, judged.day)
  return contextPack({
    day: judged.day,
    accountName: read?.markdown.accountName ?? account.name,
    currency: account.currency,
    localNow: nowIsoWithOffset(at).slice(11, 16),
    gate: judged.verdict.gate,
    alert: judged.verdict.gate === 'ALERT' && judged.alertPlan !== null ? { plan: judged.alertPlan.plan, firedAt: nowIsoWithOffset(new Date(judged.alertPlan.firedAt)).slice(11, 16) } : null,
    settings,
    live: liveOf(deps.status(), account.id),
    export: read?.markdown ?? null,
  })
}

/** One question, answered as a stream of events — `emit` gets each; the last is `done` or `refused`. */
export function createAiAsker(deps: AiDeps) {
  const busy = deps.busy ?? new Set<string>()

  return async function ask(account: Account, question: AiQuestion, emit: (event: AiStreamEvent) => void): Promise<void> {
    const at = deps.now()
    const day = headerCallDay(deps.db, account, at)
    if (day === null) return emit({ type: 'refused', reason: 'NO_DAY' })
    const judged = judge(deps, account, at, day)
    if (!judged.verdict.open) return emit({ type: 'refused', reason: judged.verdict.reason })
    if (busy.has(account.id)) return emit({ type: 'refused', reason: 'BUSY' })
    const stored = deps.keys.read()
    if (stored === null) return emit({ type: 'refused', reason: 'NO_KEY' })
    const pack = packOf(deps, account, at, { ...judged, verdict: judged.verdict })
    // NOTE-1B (D-975): his #N-7K3QM resolved before anything is spent or written — one that names no card holds the send.
    const referenced = resolveRefs(deps, account, question.text, at, pack)
    if ('unknown' in referenced) return emit({ type: 'refused', reason: 'UNKNOWN_REF', refs: referenced.unknown })

    busy.add(account.id)
    try {
      const gate = judged.verdict.gate
      const model = getGuardSettings(deps.db, account.id).ai_model
      const earlier = getAiThread(deps.db, account.id, day)
      const asked: AiBlock[] = [
        { type: 'text', text: pack },
        ...(referenced.block === null ? [] : [{ type: 'text' as const, text: referenced.block }]), // the cards he named, counted below
        ...question.images.map((image): AiBlock => ({ type: 'image', mediaType: image.media_type, base64: image.base64 })),
        { type: 'text', text: question.text },
      ]
      const request = { model, system: systemPromptFor(gate), turns: [...historyOf(earlier === null ? [] : listAiMessages(deps.db, earlier.id)), { role: 'user' as const, content: asked }] }

      const counted = await deps.client.countTokens(stored.key, request)
      if (!counted.ok) return emit({ type: 'refused', reason: counted.failure })
      const room = judged.meter.budget - judged.meter.used - counted.tokens
      if (room <= 0) return emit({ type: 'refused', reason: 'BUDGET' })

      const thread = deps.db.transaction(() => {
        const ofDay = aiThreadFor(deps.db, account.id, day, deps.newId, nowIsoWithOffset(at))
        addAiMessage(deps.db, { id: deps.newId(), thread_id: ofDay.id, role: 'USER', body: question.text, image_count: question.images.length, gate, model: null, input_tokens: 0, output_tokens: 0, outcome: null, saved_card_id: null, created_at: nowIsoWithOffset(at) })
        return ofDay
      })()

      const result = await deps.client.stream(stored.key, { ...request, maxTokens: Math.min(ANSWER_TOKENS_MAX, room) }, (text) => { emit({ type: 'delta', text }) })
      const row = {
        id: deps.newId(), thread_id: thread.id, role: 'AI' as const, body: result.text, image_count: 0, gate, model,
        input_tokens: result.inputTokens, output_tokens: result.outputTokens, outcome: result.ok ? 'ANSWERED' as const : 'FAILED' as const, saved_card_id: null, created_at: nowIsoWithOffset(deps.now()),
      }
      // The tokens are spent whatever the text: an answer that cannot be written is kept as FAILED with none, its tokens
      // still in the meter (`data-integrity-reviewer`, AI-1A N1).
      let answer
      try {
        answer = addAiMessage(deps.db, row)
      } catch (cause: unknown) {
        console.error(cause)
        answer = addAiMessage(deps.db, { ...row, id: deps.newId(), body: '', outcome: 'FAILED' })
      }
      return emit({ type: 'done', message: answer, meter: { used: tokensUsed(deps.db, account.id, day), budget: judged.meter.budget }, failure: result.ok ? null : result.failure })
    } finally {
      busy.delete(account.id)
    }
  }
}
