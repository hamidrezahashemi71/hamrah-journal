import fs from 'node:fs'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { AI_KEY_WRITE_FAILED } from '../../shared/ai/key.ts'
import type { AiStreamEvent, AiToday } from '../../shared/ai/wire.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { AI_PATH, aiRoutes } from '../http/ai-routes.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAiMessages } from '../repository/ai-threads.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { chargedOutput, type AiClient, type AiRequest, type AiResult } from './client.ts'
import { createAiKeyStore } from './key-store.ts'
import { CLAUDE_SOURCE_ID } from './save.ts'
import { ANSWER_TOKENS_MAX } from './service.ts'

/**
 * **«گفت‌وگو»'s routes against a fake Claude** (AI-1A, D-795…D-803) — nothing here spends: the client is scripted. Every
 * instant is built from LOCAL parts, so his 08:00 is 08:00 wherever the suite runs.
 *
 * Red-proofs, each against this file alone: `room <= 0` made `room < 0`; the judge before the call removed (`if
 * (!judged.verdict.open)` dropped); `failed` answers left out of `tokensUsed`'s sum — each turned a case below red.
 */
const KEY = 'sk-ant-api03-SENTINEL0000aaaa1111bbbb2222cccc3333'
const MORNING = new Date(2026, 9, 28, 8, 0)
const DAY = '2026-10-28'
const at = (hours: number, minutes: number): string => `${DAY}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00+03:30`

let temp: TempDb
let secrets: string
let ids: number
let account: Account
let calls: { counted: AiRequest[]; streamed: (AiRequest & { maxTokens: number })[] }
/** `midStream`: the answer starts, then the connection drops before the API's last event — as the real adapter sees it. */
let script: { tokens: number; result: AiResult; countFails?: 'KEY' | 'CREDIT'; midStream?: boolean }
let now: Date
let position: number | undefined
/** While set, the fake's answer waits for it — the second question arrives while the first is answered. */
let hold: Promise<void> | null

const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
const fake: AiClient = {
  countTokens(key, request) {
    expect(key).toBe(KEY)
    calls.counted.push(request)
    return Promise.resolve(script.countFails === undefined ? { ok: true, tokens: script.tokens } : { ok: false, failure: script.countFails })
  },
  async stream(key, request, onText) {
    if (hold !== null) await hold
    expect(key).toBe(KEY)
    calls.streamed.push(request)
    for (const piece of script.result.text.match(/.{1,6}/gsu) ?? []) onText(piece)
    if (script.midStream === true) return { ok: false, failure: 'OTHER', text: script.result.text, inputTokens: script.tokens, outputTokens: chargedOutput({ started: true, counted: false, outputTokens: 0, maxTokens: request.maxTokens }) }
    return script.result
  },
}
const status = (): GuardStatus => ({
  state: 'watching', account_id: account.id, login: 96_938, at: at(8, 0), broker_day: DAY, unavailable: [], unpriced: [], scale_differs: [], no_recorder: [],
  day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000, reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [],
  weights: { news_active: [], drawdown_active: false }, budget: null, sizing: null, prop: null, trades: { n: 0, max: 2 },
  ...(position === undefined ? {} : { open_positions: position }),
})

function app(sim = false): Hono {
  const hono = new Hono()
  hono.route(AI_PATH, aiRoutes({ db: temp.db, now: () => now, newId, keys: createAiKeyStore(secrets), client: fake, status, sim }))
  return hono
}

beforeEach(() => {
  temp = makeTempDb()
  secrets = path.join(temp.dataRoot, 'secrets')
  ids = 0
  now = MORNING
  position = 0
  hold = null
  calls = { counted: [], streamed: [] }
  script = { tokens: 1_000, result: { ok: true, text: 'مشاهده: قیمت بالای 2345.10 است.', inputTokens: 1_000, outputTokens: 200 } }
  account = createAccount(temp.db, makeAccount({ mt5_account_number: null }))
  saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020 }, at(7, 0))
  createAiKeyStore(secrets).write({ key: KEY, expires_on: '2026-11-20' })
})
afterEach(() => { temp.cleanup() })

const events = (text: string): AiStreamEvent[] =>
  text.split('\n').filter((line) => line.startsWith('data: ')).map((line) => JSON.parse(line.slice(6)) as AiStreamEvent)

async function ask(hono: Hono, text = 'سطح 2345.10 امروز چطور است؟'): Promise<AiStreamEvent[]> {
  const response = await hono.request(`${AI_PATH}/accounts/${account.id}/messages`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, images: [] }) })
  expect(response.status).toBe(200)
  return events(await response.text())
}
const today = async (hono: Hono): Promise<AiToday> => (await (await hono.request(`${AI_PATH}/accounts/${account.id}/today`)).json()) as AiToday

describe('a question', () => {
  it('in the MORNING streams the answer, then writes the question and the answer with their tokens', async () => {
    const got = await ask(app())
    expect(got.filter((event) => event.type === 'delta').map((event) => event.type === 'delta' ? event.text : '').join('')).toBe(script.result.text)
    expect(got.at(-1)).toMatchObject({ type: 'done', failure: null, meter: { used: 1_200, budget: 50_000 } })
    expect(listAllAiMessages(temp.db)).toMatchObject([
      { seq: 1, role: 'USER', gate: 'MORNING', input_tokens: 0, output_tokens: 0 },
      { seq: 2, role: 'AI', gate: 'MORNING', model: 'claude-sonnet-5-5', input_tokens: 1_000, output_tokens: 200, outcome: 'ANSWERED' },
    ])
    expect(calls.streamed[0]?.system).toContain('Answer in Farsi')
  })

  it('sends today only: yesterday’s and tomorrow’s cards are not in the pack', async () => {
    const card = (day: string, body: string): Card => createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { day, occurred_at: `${day}T08:00:00+03:30`, body }), 'as-recorded')
    card('2026-10-27', 'MARK-YESTERDAY')
    card('2026-10-29', 'MARK-TOMORROW')
    card(DAY, 'MARK-TODAY')
    await ask(app())
    const sent = JSON.stringify(calls.streamed[0]?.turns)
    expect(sent).toContain('MARK-TODAY')
    expect(sent).not.toContain('MARK-YESTERDAY')
    expect(sent).not.toContain('MARK-TOMORROW')
  })

  it('stops hard at the budget: no call when what is used plus the input reaches it, and the answer’s room is what is left', async () => {
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020, ai_daily_budget_tokens: 2_000 }, at(7, 0))
    await ask(app())
    expect(calls.streamed[0]?.maxTokens).toBe(Math.min(ANSWER_TOKENS_MAX, 2_000 - 1_000))
    script.tokens = 800 // 1_200 used + 800 is exactly the budget
    expect(await ask(app())).toEqual([{ type: 'refused', reason: 'BUDGET' }])
    expect(calls.streamed).toHaveLength(1)
    expect(listAllAiMessages(temp.db)).toHaveLength(2)
  })

  it('charges a call cut off mid-answer its whole max_tokens — the API had not counted its output yet', async () => {
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020, ai_daily_budget_tokens: 20_000 }, at(7, 0))
    script.midStream = true
    expect((await ask(app())).at(-1)).toMatchObject({ type: 'done', failure: 'OTHER', meter: { used: 1_000 + ANSWER_TOKENS_MAX } })
    expect(listAllAiMessages(temp.db)[1]).toMatchObject({ outcome: 'FAILED', input_tokens: 1_000, output_tokens: ANSWER_TOKENS_MAX })
  })

  it('counts a failed call’s tokens in the meter, says why in its own words, and stops at the budget after it', async () => {
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020, ai_daily_budget_tokens: 1_500 }, at(7, 0))
    script.result = { ok: false, failure: 'CREDIT', text: 'نیم', inputTokens: 1_000, outputTokens: 500 }
    expect((await ask(app())).at(-1)).toMatchObject({ type: 'done', failure: 'CREDIT', meter: { used: 1_500 } })
    expect((await today(app())).verdict).toEqual({ open: false, reason: 'BUDGET' })
    script.tokens = 10
    expect(await ask(app())).toEqual([{ type: 'refused', reason: 'BUDGET' }])
  })

  it('a refused key spends nothing and writes nothing', async () => {
    script.countFails = 'KEY'
    expect(await ask(app())).toEqual([{ type: 'refused', reason: 'KEY' }])
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('a closed gate makes no call at all — during the session, with a position open or unknown, in the simulator', async () => {
    now = new Date(2026, 9, 28, 11, 0)
    expect(await ask(app())).toEqual([{ type: 'refused', reason: 'OUTSIDE_GATES' }])
    now = MORNING
    position = 1
    expect(await ask(app())).toEqual([{ type: 'refused', reason: 'POSITION' }])
    position = undefined
    expect(await ask(app())).toEqual([{ type: 'refused', reason: 'POSITION' }])
    position = 0
    expect(await ask(app(true))).toEqual([{ type: 'refused', reason: 'SIM' }])
    expect(calls.counted).toEqual([])
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('takes one question at a time per account', async () => {
    const hono = app()
    let release = (): void => undefined
    hold = new Promise<void>((resolve) => { release = resolve })
    const first = ask(hono)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(await ask(hono)).toEqual([{ type: 'refused', reason: 'BUSY' }])
    release()
    expect((await first).at(-1)).toMatchObject({ type: 'done' })
  })
})

/**
 * **`#N-7K3QM` in a question** (NOTE-1B, D-975): resolved to that card's text, or — when it names no card of this
 * account — the send held, nothing spent or written, the ids said (the owner's plan-mode ruling). Red-proof: the
 * resolution left out of `service.ts` (the known case red), the refusal turned into a send (the unknown case red).
 */
describe('a #ref in a question', () => {
  const note = (day: string, body: string, owner = account.id): Card =>
    createCard(temp.db, makeCardOfKind(owner, CARD_KINDS.NOTE, { day, occurred_at: `${day}T08:00:00+03:30`, timeframe: null, body }), { by: 'owner' })

  it('sends the card it names — another day’s too — as day.md writes it, counted with the pack', async () => {
    const named = note('2026-10-20', 'MARK-NAMED-LESSON')
    const got = await ask(app(), `این را با امروز مقایسه کن: #${String(named.ref).toLowerCase()}`)
    expect(got.at(-1)).toMatchObject({ type: 'done', failure: null })
    const sent = JSON.stringify(calls.streamed[0]?.turns)
    expect(sent).toContain(`## ${String(named.ref)} — 2026-10-20`)
    expect(sent).toContain(`#note ${String(named.ref)}`)
    expect(sent).toContain('MARK-NAMED-LESSON')
    expect(JSON.stringify(calls.counted[0]?.turns)).toContain('MARK-NAMED-LESSON')
    expect(listAllAiMessages(temp.db)[0]?.body, 'his question is stored as he typed it').toBe(`این را با امروز مقایسه کن: #${String(named.ref).toLowerCase()}`)
  })

  it('does not send twice a card the pack already carries', async () => {
    const today = note(DAY, 'MARK-TODAY-ONCE')
    await ask(app(), `#${String(today.ref)}`)
    expect(JSON.stringify(calls.streamed[0]?.turns).split('MARK-TODAY-ONCE')).toHaveLength(2)
  })

  it('holds the send for an id that names no card here — unknown, in the bin, another account’s — spending and writing nothing', async () => {
    const binned = note('2026-10-21', 'in the bin')
    deleteCard(temp.db, binned.id, at(7, 30))
    const elsewhere = note('2026-10-21', 'another account', createAccount(temp.db, makeAccount({ name: 'Other', mt5_account_number: null })).id)
    for (const ref of ['N-ZZZZZ', String(binned.ref), String(elsewhere.ref)]) {
      expect(await ask(app(), `ببین #${ref} و دوباره`), ref).toEqual([{ type: 'refused', reason: 'UNKNOWN_REF', refs: [ref] }])
    }
    expect(calls.counted).toEqual([])
    expect(calls.streamed).toEqual([])
    expect(listAllAiMessages(temp.db)).toEqual([])
  })
})

describe('«ذخیره به‌عنوان #analysis»', () => {
  it('writes an ANALYSIS card with the existing fields — author AI, the journal’s Claude — once, and marks the answer', async () => {
    script.result = { ok: true, text: 'سناریو روی 2345.10.\n\n```scenario\n{"symbol":"XAUUSD"}\n```', inputTokens: 1_000, outputTokens: 200 }
    const done = (await ask(app())).at(-1)
    if (done?.type !== 'done') throw new Error('answered above')
    const save = () => app().request(`${AI_PATH}/messages/${done.message.id}/save-analysis`, { method: 'POST' })
    const response = await save()
    expect(response.status).toBe(201)
    const card = (await response.json()) as Card
    expect(getCard(temp.db, card.id)).toMatchObject({ kind: 'ANALYSIS', day: DAY, author: 'AI', author_source_id: CLAUDE_SOURCE_ID, body: 'سناریو روی 2345.10.' })
    expect(listAllAiMessages(temp.db)[1]?.saved_card_id).toBe(card.id)
    expect((await save()).status).toBe(409)
  })

  it('writes the symbol its scenario names onto the card (BRK-1, D-871)', async () => {
    const block = JSON.stringify({ symbol: 'EURUSD', direction: 'LONG', entry: '1.1000', stop: '1.0950', target: '1.1100', trigger: 'شکست', invalidation: 'زیر 1.0950' })
    const fence = '`'.repeat(3)
    script.result = { ok: true, text: ['خرید.', '', `${fence}scenario`, block, fence].join('\n'), inputTokens: 1_000, outputTokens: 200 }
    const done = (await ask(app())).at(-1)
    if (done?.type !== 'done') throw new Error('answered above')
    const response = await app().request(`${AI_PATH}/messages/${done.message.id}/save-analysis`, { method: 'POST' })
    expect(getCard(temp.db, ((await response.json()) as Card).id)?.analysis_symbol).toBe('EURUSD')
  })
})

describe('the key', () => {
  it('is answered as set, its last four and days left — never itself', async () => {
    const hono = app()
    const put = await hono.request(`${AI_PATH}/key`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: KEY, expires_on: '2026-11-04' }) })
    const answers = [await put.text(), await (await hono.request(`${AI_PATH}/key`)).text(), JSON.stringify(await today(hono))]
    for (const answer of answers) expect(answer).not.toContain(KEY.slice(0, 20))
    expect(JSON.parse(answers[1] ?? '')).toEqual({ set: true, last4: '3333', expires_on: '2026-11-04', days_left: 7 })
    expect(fs.readdirSync(secrets)).toEqual(['anthropic.json'])
  })

  it('a write data/secrets refuses is its own answer, not a format error (AI-1B item 00)', async () => {
    const hono = new Hono()
    const refusing = { read: () => null, write: () => { throw new Error('EACCES: permission denied') } }
    hono.route(AI_PATH, aiRoutes({ db: temp.db, now: () => now, newId, keys: refusing, client: fake, status, sim: false }))
    const put = await hono.request(`${AI_PATH}/key`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: KEY, expires_on: '2026-11-04' }) })
    expect(put.status).toBe(500)
    const body = await put.text()
    expect(JSON.parse(body)).toEqual({ error: AI_KEY_WRITE_FAILED })
    expect(body).not.toContain(KEY.slice(0, 20))
  })
})
