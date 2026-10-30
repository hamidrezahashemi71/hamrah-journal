import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { EVENING_MARK, eveningDraftBody, parseEveningDraft } from '../../shared/ai/evening.ts'
import { AiQuestionSchema } from '../../shared/ai/wire.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { eveningAsked, latestEveningDraft, listAllAiMessages, tokensUsed } from '../repository/ai-threads.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard } from '../repository/cards.ts'
import { addDayEnd, deleteDayEnd } from '../repository/day-ends.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { makeAccount, makeCardOfKind, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { AiClient, AiResult } from './client.ts'
import { EVENING_ANSWER_TOKENS, makeEveningDraft, type EveningDeps } from './evening.ts'
import { createEveningPass } from './evening-pass.ts'
import { createAiKeyStore } from './key-store.ts'

/**
 * **The evening draft against a fake Claude** (AI-1C, D-827) — nothing here spends. Every instant is built from LOCAL
 * parts, so his 17:10 is 17:10 wherever the suite runs. The draft is judged by `evening-draft.test.ts`; this file holds
 * the steps around it: the day end, the gate, the budget, the lock, what is kept and what is charged.
 *
 * Red-proofs, each against this file alone: the `getDayEnd` check in `shut` removed (gates off, the draft ran before
 * «پایان روز»); `+ EVENING_ANSWER_TOKENS` dropped from `fits` (the budget case ran); the pass's `eveningAsked` check
 * removed (the once-a-day case called twice); the second `shut` under the lock removed (the taken-back case wrote).
 */
const KEY = 'sk-ant-api03-SENTINEL0000aaaa1111bbbb2222cccc3333'
const LOGIN = 96_938
const OFFSET = 120
const DAY = '2026-10-28'
const EVENING = new Date(2026, 9, 28, 17, 10)

let temp: TempDb
let ids: number
let account: Account
let now: Date
let position: number | undefined
let script: { tokens: number; result: AiResult }
let calls: { counted: number; streamed: number }
let trade: Card

const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

const fake: AiClient = {
  countTokens(key) {
    expect(key).toBe(KEY)
    calls.counted += 1
    return Promise.resolve({ ok: true, tokens: script.tokens })
  },
  stream(key, request) {
    expect(key).toBe(KEY)
    expect(request.maxTokens).toBe(EVENING_ANSWER_TOKENS)
    calls.streamed += 1
    return Promise.resolve(script.result)
  },
}
const status = (): GuardStatus => ({
  state: 'watching', account_id: account.id, login: LOGIN, at: DAY, broker_day: DAY, unavailable: [], unpriced: [], scale_differs: [], no_recorder: [],
  day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000, reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [],
  weights: { news_active: [], drawdown_active: false }, budget: null, sizing: null, prop: null, trades: null,
  ...(position === undefined ? {} : { open_positions: position }),
})
const deps = (changed: Partial<EveningDeps> = {}): EveningDeps => ({
  db: temp.db, now: () => now, newId, keys: createAiKeyStore(path.join(temp.dataRoot, 'secrets')), client: fake, status, sim: false,
  busy: new Set(), eveningNotes: new Map(), ...changed,
})

const answer = (best: string): AiResult => ({
  ok: true, inputTokens: 3_000, outputTokens: 400,
  text: `\`\`\`evening\n${JSON.stringify({ best, mistake: '', tomorrow: 'فقط از پلن', trades: [{ ref: 'T1', exit_why: null, mistakes: [] }], plans: [] })}\n\`\`\``,
})
const settings = (changed: Partial<typeof DEFAULT_GUARD_SETTINGS> = {}): void => {
  saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020, ...changed }, `${DAY}T07:0${String(ids % 10)}:00+03:30`)
}
const endTheDay = (): void => {
  addDayEnd(temp.db, { id: newId(), account_id: account.id, broker_day: DAY, ended_at: '2026-10-28T13:30:00.000Z', ended_by: 'MANUAL', end_note: null })
}

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  now = EVENING
  position = 0
  calls = { counted: 0, streamed: 0 }
  script = { tokens: 3_000, result: answer('منتظر ستاپ ماندم') }
  account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: `${DAY}T07:00:00+03:30` })
  trade = createCard(temp.db, makeTradeCard(account.id, { id: newId(), day: DAY, occurred_at: `${DAY}T11:00:00+03:30` }), 'as-recorded')
  createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { id: newId(), day: '2026-10-27', occurred_at: '2026-10-27T11:00:00+03:30', body: 'دیروز 4123.45' }), 'as-recorded')
  settings()
  createAiKeyStore(path.join(temp.dataRoot, 'secrets')).write({ key: KEY, expires_on: '2026-11-20' })
  endTheDay()
})
afterEach(() => { temp.cleanup() })

describe('the evening draft', () => {
  it('is kept in the day’s thread — the mark, then the draft written by code with the card’s id — and counted in the meter', async () => {
    const made = await makeEveningDraft(deps(), account)
    const draft = { best: 'منتظر ستاپ ماندم', mistake: '', tomorrow: 'فقط از پلن', trades: [{ card_id: trade.id, exit_why: null, mistakes: [] }], plans: [] }
    expect(made).toEqual({ state: 'made', draft })
    const [question, kept] = listAllAiMessages(temp.db)
    expect(question).toMatchObject({ role: 'USER', body: EVENING_MARK, gate: 'EVENING' })
    expect(kept).toMatchObject({ role: 'AI', outcome: 'ANSWERED', body: eveningDraftBody(draft), input_tokens: 3_000, output_tokens: 400 })
    expect(parseEveningDraft(latestEveningDraft(temp.db, account.id, DAY)?.body ?? '')).toEqual(draft)
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(3_400)
  })

  it('is given today and nothing from another day', async () => {
    const seen: string[] = []
    const reading: AiClient = { ...fake, countTokens: (key, request) => { seen.push(JSON.stringify(request.turns)); return fake.countTokens(key, request) } }
    await makeEveningDraft(deps({ client: reading }), account)
    expect(seen[0]).toContain('Evening pack')
    expect(seen[0]).not.toContain('4123.45')
  })

  it('is never made before «پایان روز» — with the time gates on, and off', async () => {
    deleteDayEnd(temp.db, account.id, DAY)
    expect(await makeEveningDraft(deps(), account)).toEqual({ state: 'refused', refusal: { reason: 'NOT_ENDED', figure: null } })
    settings({ ai_time_gates: 0 })
    expect(await makeEveningDraft(deps(), account)).toEqual({ state: 'refused', refusal: { reason: 'NOT_ENDED', figure: null } })
    expect(calls.counted + calls.streamed).toBe(0)
  })

  it('is never made while a position is open or not known, in the simulator, or without a key', async () => {
    position = 1
    expect(await makeEveningDraft(deps(), account)).toMatchObject({ refusal: { reason: 'POSITION' } })
    position = undefined
    expect(await makeEveningDraft(deps(), account)).toMatchObject({ refusal: { reason: 'POSITION' } })
    position = 0
    expect(await makeEveningDraft(deps({ sim: true }), account)).toMatchObject({ refusal: { reason: 'SIM' } })
    expect(await makeEveningDraft(deps({ keys: { read: () => null, write: () => undefined } }), account)).toMatchObject({ refusal: { reason: 'NO_KEY' } })
    expect(calls.counted + calls.streamed).toBe(0)
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('makes no call when the answer would not fit whole in the budget — one line, no row', async () => {
    settings({ ai_daily_budget_tokens: 3_000 + EVENING_ANSWER_TOKENS - 1 })
    expect(await makeEveningDraft(deps(), account)).toEqual({ state: 'refused', refusal: { reason: 'BUDGET_SHORT', figure: null } })
    expect(calls.streamed).toBe(0)
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('refuses a draft with a figure the export does not hold: no draft, the answer kept FAILED, its tokens in the meter', async () => {
    script = { tokens: 3_000, result: answer('صبر 47 دقیقه') }
    expect(await makeEveningDraft(deps(), account)).toEqual({ state: 'refused', refusal: { reason: 'INVENTED', figure: '47' } })
    expect(listAllAiMessages(temp.db)[1]).toMatchObject({ outcome: 'FAILED' })
    expect(latestEveningDraft(temp.db, account.id, DAY)).toBeNull()
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(3_400)
  })

  it('keeps what a call spent when its answer cannot be written — FAILED and empty, the tokens in the meter', async () => {
    const refused = answer('صبر 47 دقیقه')
    script = { tokens: 3_000, result: { ...refused, text: `${refused.text}\n${'x'.repeat(40_001)}` } }
    expect(await makeEveningDraft(deps(), account)).toEqual({ state: 'refused', refusal: { reason: 'OTHER', figure: null } })
    expect(listAllAiMessages(temp.db)[1]).toMatchObject({ role: 'AI', outcome: 'FAILED', body: '', input_tokens: 3_000, output_tokens: 400 })
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(3_400)
  })

  it('charges a client that throws its input and its whole max_tokens — over, never under', async () => {
    const throwing: AiClient = { ...fake, stream: () => Promise.reject(new Error('socket hang up')) }
    expect(await makeEveningDraft(deps({ client: throwing }), account)).toMatchObject({ refusal: { reason: 'OTHER' } })
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(3_000 + EVENING_ANSWER_TOKENS)
  })

  it('judges again under the lock: the day end taken back while the input was counted, nothing written', async () => {
    const slow: AiClient = { ...fake, countTokens: (key, request) => { deleteDayEnd(temp.db, account.id, DAY); return fake.countTokens(key, request) } }
    expect(await makeEveningDraft(deps({ client: slow }), account)).toMatchObject({ refusal: { reason: 'NOT_ENDED' } })
    expect(calls.streamed).toBe(0)
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('a re-run on his press writes a second draft, and the newest is the one the review opens with', async () => {
    const shared = deps()
    await makeEveningDraft(shared, account)
    script = { tokens: 3_000, result: answer('صبر کردم') }
    await makeEveningDraft(shared, account)
    expect(parseEveningDraft(latestEveningDraft(temp.db, account.id, DAY)?.body ?? '')?.best).toBe('صبر کردم')
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(6_800)
  })
})

describe('the evening pass', () => {
  it('runs once per broker day by itself, and only after «پایان روز»', async () => {
    deleteDayEnd(temp.db, account.id, DAY)
    const shared = deps()
    const pass = createEveningPass(shared)
    pass.tick(now)
    await settled()
    expect(calls.counted).toBe(0)
    endTheDay()
    pass.tick(now)
    await settled()
    expect(calls.streamed).toBe(1)
    expect(eveningAsked(temp.db, account.id, DAY)).toBe(true)
    pass.tick(now)
    await settled()
    expect(calls.streamed).toBe(1)
  })

  it('tries again on the next tick while a position is open, and not after a refusal that read the day', async () => {
    const shared = deps()
    const pass = createEveningPass(shared)
    position = 1
    pass.tick(now)
    await settled()
    expect(calls.counted).toBe(0)
    position = 0
    settings({ ai_daily_budget_tokens: 3_000 + EVENING_ANSWER_TOKENS - 1 })
    pass.tick(now)
    await settled()
    expect(calls.counted).toBe(1)
    pass.tick(now)
    await settled()
    expect(calls.counted).toBe(1)
  })
})

async function settled(): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) await new Promise((settle) => { setImmediate(settle) })
}

describe('the evening mark', () => {
  it('cannot be typed: a question that begins with it is refused', () => {
    expect(AiQuestionSchema.safeParse({ text: EVENING_MARK, images: [] }).success).toBe(false)
    expect(AiQuestionSchema.safeParse({ text: 'پیش‌نویس مرور چه شد؟', images: [] }).success).toBe(true)
  })
})
