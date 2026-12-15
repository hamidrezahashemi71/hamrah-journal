import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { MORNING_MARK } from '../../shared/ai/morning.ts'
import { AiQuestionSchema } from '../../shared/ai/wire.ts'
import { brokerDayStart, brokerNowUnix, DAY_SECONDS } from '../../shared/broker-day.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllAiMessages, tokensUsed } from '../repository/ai-threads.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard, getCard, listCardsByDay } from '../repository/cards.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { listInstruments } from '../repository/instruments.ts'
import { daySymbolFor } from '../repository/latest-symbol.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { AiClient, AiResult } from './client.ts'
import { createAiKeyStore } from './key-store.ts'
import { makeMorningCard, MORNING_ANSWER_TOKENS, type MorningDeps } from './morning.ts'
import { createMorningPass, morningDue } from './morning-pass.ts'
import type { M1Bar } from '../domain/ai/morning-pack.ts'
import { CLAUDE_SOURCE_ID } from './save.ts'

/**
 * **The morning card against a fake Claude and fake bars** (AI-1B) — nothing here spends, and nothing reads MetaTrader:
 * the bars are this file's. Every instant is built from LOCAL parts, so his 09:10 is 09:10 wherever the suite runs.
 *
 * Red-proofs, each against this file alone: the budget's `+ MORNING_ANSWER_TOKENS` dropped turned the budget case red;
 * the pass's `morningAsked` check removed turned the once-a-day case red; the card path's `keepSpent` dropped turned
 * the unwritable-answer case red; the second judging's open check removed turned the under-the-lock case red.
 */
const KEY = 'sk-ant-api03-SENTINEL0000aaaa1111bbbb2222cccc3333'
const LOGIN = 96_938
const OFFSET = 120
const BEFORE = new Date(2026, 9, 28, 9, 10) // 20 minutes before his 09:30 window
const DAY = '2026-10-28'

let temp: TempDb
let ids: number
let account: Account
let now: Date
let position: number | undefined
let script: { tokens: number; result: AiResult }
let calls: { counted: number; streamed: number; reads: number }

const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

/** Thirty-five broker days of minutes, 01:00–23:00, each hour's range its own — and today's closed hours. */
function m1Around(nowBroker: number): M1Bar[] {
  const today = brokerDayStart(nowBroker)
  const bars: M1Bar[] = []
  for (let back = 35; back >= 0; back -= 1) {
    const day = today - back * DAY_SECONDS
    for (let time = day + 3600; time < Math.min(day + 23 * 3600, nowBroker); time += 60) {
      const hour = Math.floor((time - day) / 3600)
      bars.push({ time, high_scaled: 400_000 + back * 100 + hour * 10 + 5, low_scaled: 400_000 + back * 100 + hour * 10 - 5 })
    }
  }
  return bars
}
const bars: BarsSource = {
  readBars(symbol, from, to) {
    calls.reads += 1
    const all = m1Around(brokerNowUnix(now, OFFSET))
    return Promise.resolve({ state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 100, bars: all.filter((bar) => bar.time >= from && bar.time <= to) } })
  },
}
const fake: AiClient = {
  countTokens(key) {
    expect(key).toBe(KEY)
    calls.counted += 1
    return Promise.resolve({ ok: true, tokens: script.tokens })
  },
  stream(key, request) {
    expect(key).toBe(KEY)
    expect(request.maxTokens).toBe(MORNING_ANSWER_TOKENS)
    calls.streamed += 1
    return Promise.resolve(script.result)
  },
}
const status = (): GuardStatus => watching(account.id, LOGIN)
const watching = (accountId: string, login: number): GuardStatus => ({
  state: 'watching', account_id: accountId, login, at: DAY, broker_day: DAY, unavailable: [], unpriced: [], scale_differs: [], no_recorder: [],
  day_pnl_minor: 0, balance_at_day_start_minor: 1_000_000, reader: 'answering', recorded_at: null, moves_at: null, calendar: 'fresh', price_unjudged: [],
  weights: { news_active: [], drawdown_active: false }, budget: null, sizing: null, prop: null, trades: null,
  ...(position === undefined ? {} : { open_positions: position }),
})
const deps = (changed: Partial<MorningDeps> = {}): MorningDeps => ({
  db: temp.db, now: () => now, newId, keys: createAiKeyStore(path.join(temp.dataRoot, 'secrets')), client: fake, status, sim: false, bars,
  busy: new Set(), notes: new Map(), ...changed,
})

/** Yesterday (back = 1) at 22:00 made its high; at 01:00 its low — the two zones Claude is scripted to pick. */
const YESTERDAY_HIGH = '4003.25'
const YESTERDAY_BAND = ['4003.15', '4003.25'] as const
const YESTERDAY_LOW = '4001.05'
const answerWith = (level: string): AiResult => ({
  ok: true, inputTokens: 3_000, outputTokens: 400,
  text: `ساختار: دیروز رنج.\n\`\`\`morning\n${JSON.stringify({
    narrative: `سقف دیروز ${YESTERDAY_HIGH}.`,
    zones: [
      { source: 'PREV_DAY_HIGH', level, low: YESTERDAY_BAND[0], high: YESTERDAY_BAND[1] },
      { source: 'PREV_DAY_LOW', level: YESTERDAY_LOW, low: YESTERDAY_LOW, high: '4001.15' },
    ],
  })}\n\`\`\``,
})

/** A #plan on `symbol` — every account holds XAUUSD and US30 (0027's seed), so his latest card names the one. */
const plan = (accountId: string, symbol: string, occurredAt: string): void => {
  createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { id: newId(), day: occurredAt.slice(0, 10), occurred_at: occurredAt, symbol }), 'as-recorded')
}

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  now = BEFORE
  position = 0
  calls = { counted: 0, streamed: 0, reads: 0 }
  script = { tokens: 3_000, result: answerWith(YESTERDAY_HIGH) }
  account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: `${DAY}T07:00:00+03:30` })
  plan(account.id, 'XAUUSD', '2026-10-27T10:00:00+03:30')
  saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020 }, `${DAY}T07:00:00+03:30`)
  createAiKeyStore(path.join(temp.dataRoot, 'secrets')).write({ key: KEY, expires_on: '2026-11-20' })
})
afterEach(() => { temp.cleanup() })

describe('the morning card', () => {
  it('is ONE #analysis by Claude: the narrative, the zones with their sources, the empty context slot, at most two', async () => {
    const made = await makeMorningCard(deps(), account)
    expect(made.state).toBe('made')
    if (made.state !== 'made') return
    const card = getCard(temp.db, made.card.id)
    // Its symbol, the morning question's (BRK-1, D-871).
    expect(card).toMatchObject({ kind: CARD_KINDS.ANALYSIS.id, author: 'AI', author_source_id: CLAUDE_SOURCE_ID, day: DAY, analysis_symbol: 'XAUUSD' })
    expect(card?.body).toContain(`1. سقف دیروز: ${YESTERDAY_HIGH} (${YESTERDAY_BAND[0]}–${YESTERDAY_BAND[1]})`)
    expect(card?.body).toContain('پیشنهاد ساختار: —')
    expect(card?.body).toContain('حداکثر دو ناحیه را تأیید کنید.')
    const [question, answer] = listAllAiMessages(temp.db)
    expect(question).toMatchObject({ role: 'USER', body: `${MORNING_MARK} XAUUSD`, gate: 'MORNING' })
    expect(answer).toMatchObject({ role: 'AI', outcome: 'ANSWERED', saved_card_id: made.card.id, input_tokens: 3_000, output_tokens: 400 })
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(3_400)
  })

  it('rejects a card that invents a level: no card, the answer kept FAILED, its tokens in the meter', async () => {
    script = { tokens: 3_000, result: answerWith('4003.40') }
    expect(await makeMorningCard(deps(), account)).toEqual({ state: 'refused', refusal: { reason: 'INVENTED', figure: '4003.40' } })
    expect(listCardsByDay(temp.db, account.id, DAY)).toEqual([])
    expect(listAllAiMessages(temp.db)[1]).toMatchObject({ outcome: 'FAILED', saved_card_id: null })
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(3_400)
  })

  it('keeps what a call spent when its answer cannot be written — FAILED and empty, no card, the tokens in the meter', async () => {
    const valid = answerWith(YESTERDAY_HIGH)
    script = { tokens: 3_000, result: valid.ok ? { ...valid, text: `${valid.text}\n${'x'.repeat(40_001)}` } : valid }
    expect(await makeMorningCard(deps(), account)).toEqual({ state: 'refused', refusal: { reason: 'OTHER', figure: null } })
    expect(listCardsByDay(temp.db, account.id, DAY).filter((card) => card.author === 'AI')).toEqual([])
    expect(listAllAiMessages(temp.db)[1]).toMatchObject({ role: 'AI', outcome: 'FAILED', body: '', input_tokens: 3_000, output_tokens: 400 })
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(3_400)
  })

  it('charges a client that throws its input and its whole max_tokens — over, never under', async () => {
    const throwing: AiClient = { ...fake, stream: () => Promise.reject(new Error('socket hang up')) }
    expect(await makeMorningCard(deps({ client: throwing }), account)).toMatchObject({ refusal: { reason: 'OTHER' } })
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(3_000 + MORNING_ANSWER_TOKENS)
  })

  it('judges again under the lock: a position opened while the bars were read shuts it, nothing written', async () => {
    const slow: BarsSource = { readBars: (...args) => { position = 1; return bars.readBars(...args) } }
    expect(await makeMorningCard(deps({ bars: slow }), account)).toMatchObject({ refusal: { reason: 'POSITION' } })
    expect(calls.streamed).toBe(0)
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('makes no call when the answer would not fit whole in the budget — and says so in one line', async () => {
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020, ai_daily_budget_tokens: 3_000 + MORNING_ANSWER_TOKENS - 1 }, `${DAY}T07:01:00+03:30`)
    expect(await makeMorningCard(deps(), account)).toEqual({ state: 'refused', refusal: { reason: 'BUDGET_SHORT', figure: null } })
    expect(calls.streamed).toBe(0)
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('is never made while a position is open or not known, in the simulator, without a key, or in the session', async () => {
    position = 1
    expect(await makeMorningCard(deps(), account)).toMatchObject({ refusal: { reason: 'POSITION' } })
    position = undefined
    expect(await makeMorningCard(deps(), account)).toMatchObject({ refusal: { reason: 'POSITION' } })
    position = 0
    expect(await makeMorningCard(deps({ sim: true }), account)).toMatchObject({ refusal: { reason: 'SIM' } })
    expect(await makeMorningCard(deps({ keys: { read: () => null, write: () => undefined } }), account)).toMatchObject({ refusal: { reason: 'NO_KEY' } })
    now = new Date(2026, 9, 28, 10, 0)
    expect(await makeMorningCard(deps(), account)).toMatchObject({ refusal: { reason: 'OUTSIDE_GATES' } })
    expect(calls.reads + calls.counted + calls.streamed).toBe(0)
  })

  it('takes the symbol of his latest #plan or #trade, and refuses when two instruments and no card leave it unnamed', async () => {
    const bare = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN + 1 }))
    recordOffset(temp.db, { account_id: bare.id, login: LOGIN + 1, broker_day: DAY, offset_minutes: OFFSET, measured_at: `${DAY}T07:00:00+03:30` })
    saveGuardSettings(temp.db, bare.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020 }, `${DAY}T07:00:00+03:30`)
    const flat = (): GuardStatus => watching(bare.id, LOGIN + 1)
    expect(listInstruments(temp.db, bare.id).map((row) => row.symbol)).toEqual(['US30', 'XAUUSD'])
    expect(await makeMorningCard(deps({ status: flat }), bare)).toEqual({ state: 'refused', refusal: { reason: 'NO_SYMBOL', figure: null } })
    plan(bare.id, 'US30', '2026-10-26T10:00:00+03:30')
    plan(bare.id, 'XAUUSD', '2026-10-27T10:00:00+03:30')
    expect(daySymbolFor(temp.db, bare)).toBe('XAUUSD')
  })

  it('a re-run on his press adds a second card; the first stays', async () => {
    const shared = deps()
    await makeMorningCard(shared, account)
    await makeMorningCard(shared, account)
    expect(listCardsByDay(temp.db, account.id, DAY).filter((card) => card.author === 'AI')).toHaveLength(2)
  })
})

describe('the morning pass', () => {
  it('is due in the 30 minutes before the first allowed hour, across midnight too, and never without one', () => {
    expect([morningDue(539, 570), morningDue(540, 570), morningDue(569, 570), morningDue(570, 570)]).toEqual([false, true, true, false])
    expect([morningDue(1430, 10), morningDue(5, 10), morningDue(10, 10)]).toEqual([true, true, false])
    expect(morningDue(540, null)).toBe(false)
  })

  it('runs once per broker day by itself, and not before the window', async () => {
    const shared = deps()
    const pass = createMorningPass(shared)
    now = new Date(2026, 9, 28, 8, 50)
    pass.tick(now)
    await settled()
    expect(calls.reads).toBe(0)
    now = BEFORE
    pass.tick(now)
    await settled()
    expect(calls.streamed).toBe(1)
    pass.tick(now)
    now = new Date(2026, 9, 28, 9, 20)
    pass.tick(now)
    await settled()
    expect(calls.streamed).toBe(1)
    expect(listCardsByDay(temp.db, account.id, DAY).filter((card) => card.author === 'AI')).toHaveLength(1)
  })
})

/**
 * The pass does not await its call. Every fake here answers at once, so the attempt is a chain of promises that a few
 * turns of the event loop run to its end — the test waits those turns, then reads what was written.
 */
async function settled(): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) await new Promise((settle) => { setImmediate(settle) })
}

describe('the mark', () => {
  it('cannot be typed: a question that begins with it is refused', () => {
    expect(AiQuestionSchema.safeParse({ text: `${MORNING_MARK} XAUUSD`, images: [] }).success).toBe(false)
    expect(AiQuestionSchema.safeParse({ text: 'کارت صبح چه شد؟', images: [] }).success).toBe(true)
  })
})
