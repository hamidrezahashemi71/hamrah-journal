import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { MORNING_MARK } from '../../shared/ai/morning.ts'
import { brokerDayStart, brokerNowUnix, DAY_SECONDS } from '../../shared/broker-day.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { PlanBuildAnswer } from '../../shared/plan-build/facts.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { AiMessage } from '../../shared/schemas/ai-thread.ts'
import type { M1Bar } from '../domain/ai/morning-pack.ts'
import { createAccount } from '../repository/accounts.ts'
import { addAiMessage, addAiThread, listAllAiMessages } from '../repository/ai-threads.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard, listCardsByDay } from '../repository/cards.ts'
import { NO_BARS, type BarsSource } from '../terminal/bars-source.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { dayAttachments } from './day-attachments.ts'
import { PLAN_BUILD_PATH, planBuildRoutes } from './plan-build.ts'

/**
 * **«ساخت #plan»'s read, against fake bars** (PLAN-3 item 2, D-836, D-839) — the answer read from the journal by its
 * id and this account, the bar pack read at the press, nothing written.
 *
 * Red-proofs, each against this file alone: `answerToBuild` with its account condition made always true turned the
 * other-account case red; `near` without its one-tick tolerance turned the snapped-scenario case red; the card-body
 * offer removed from `planOffersOf` turned the hand-written case red (UX-7 item 8).
 */
const LOGIN = 96_938
const OFFSET = 120
const DAY = '2026-10-28'
const NOW = new Date(2026, 9, 28, 9, 10)

let temp: TempDb
let ids: number
let account: Account
let reads: number
const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

/** Thirty-five broker days of minutes, 01:00–23:00, each hour's range its own (1.00 wide) — and today's closed hours. */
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
const BARS: BarsSource = {
  readBars(symbol, from, to) {
    reads += 1
    const all = m1Around(brokerNowUnix(NOW, OFFSET))
    return Promise.resolve({ state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 100, bars: all.filter((bar) => bar.time >= from && bar.time <= to) } })
  },
}

/** Yesterday's high: its hour 22, back 1 — 4003.25, its hour's band 4003.15–4003.25. */
const MORNING = `\`\`\`morning\n${JSON.stringify({
  narrative: 'دیروز رنج.',
  zones: [
    { source: 'PREV_DAY_HIGH', level: '4003.25', low: '4003.15', high: '4003.25' },
    { source: 'PREV_DAY_LOW', level: '4001.05', low: '4001.05', high: '4001.15' },
  ],
})}\n\`\`\``
const scenario = (entry: string): string => `فروش در سقف دیروز.\n\`\`\`scenario\n${JSON.stringify({
  symbol: 'XAUUSD', direction: 'SHORT', entry, stop: '4005.00', target: '3990.00', trigger: 'کندل نزولی M5', invalidation: 'بسته‌شدن بالای سقف',
  grade: 'B', grade_why: 'روز رنج است.',
})}\n\`\`\``

function thread(of: Account): string {
  const id = newId()
  addAiThread(temp.db, { id, account_id: of.id, broker_day: DAY, created_at: `${DAY}T09:00:00+03:30` })
  return id
}
function message(threadId: string, role: 'USER' | 'AI', body: string, savedCardId: string | null = null): AiMessage {
  const answer = role === 'AI'
  return addAiMessage(temp.db, {
    id: newId(), thread_id: threadId, role, body, image_count: 0, gate: 'MORNING', model: answer ? 'claude-sonnet-5-5' : null,
    input_tokens: answer ? 1_000 : 0, output_tokens: answer ? 200 : 0, outcome: answer ? 'ANSWERED' : null, saved_card_id: savedCardId,
    created_at: `${DAY}T09:00:00+03:30`,
  })
}
const analysis = (of: Account): string => createCard(temp.db, makeCardOfKind(of.id, CARD_KINDS.ANALYSIS, { id: newId(), day: DAY, author: 'AI' }), 'as-recorded').id

const handWritten = (body: string): string => createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.ANALYSIS, { id: newId(), day: DAY, body }), 'as-recorded').id

async function buildCard(cardId: string): Promise<PlanBuildAnswer> {
  const app = new Hono().route(PLAN_BUILD_PATH, planBuildRoutes(BARS, temp.db, () => NOW))
  const response = await app.request(PLAN_BUILD_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account_id: account.id, card_id: cardId, item: 0 }) })
  expect(response.status).toBe(200)
  return (await response.json()) as PlanBuildAnswer
}

async function build(messageId: string, item = 0, bars: BarsSource = BARS, of: Account = account): Promise<PlanBuildAnswer> {
  const app = new Hono().route(PLAN_BUILD_PATH, planBuildRoutes(bars, temp.db, () => NOW))
  const response = await app.request(PLAN_BUILD_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account_id: of.id, message_id: messageId, item }) })
  expect(response.status).toBe(200)
  return (await response.json()) as PlanBuildAnswer
}

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  reads = 0
  account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: `${DAY}T07:00:00+03:30` })
})
afterEach(() => { temp.cleanup() })

describe('«ساخت #plan» on a morning card', () => {
  it('reads the zone the press names, as the card judged it, with the pack’s ATR and levels — and writes nothing', async () => {
    const cardId = analysis(account)
    const morning = thread(account)
    message(morning, 'USER', `${MORNING_MARK} XAUUSD`)
    const answer = message(morning, 'AI', MORNING, cardId)
    const before = [listCardsByDay(temp.db, account.id, DAY), listAllAiMessages(temp.db)]

    const read = await build(answer.id, 0)
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.facts).toMatchObject({
      symbol: 'XAUUSD', price_scale: 100, direction: null, atr_scaled: 10, refused_figure: null, proposal: null, chosen_grade: null, trigger: null,
      entry: { source: 'PREV_DAY_HIGH', scaled: 400_325, low: 400_315, high: 400_325 }, analysis_card_id: cardId,
    })
    expect(read.facts.candidates.map((level) => level.source)).toEqual(expect.arrayContaining(['PREV_DAY_HIGH', 'PREV_DAY_LOW', 'SESSION_HIGH', 'SESSION_LOW']))
    expect(await build(answer.id, 1)).toMatchObject({ ok: true, facts: { entry: { source: 'PREV_DAY_LOW', scaled: 400_105 } } })
    expect(reads).toBeGreaterThan(0)
    expect([listCardsByDay(temp.db, account.id, DAY), listAllAiMessages(temp.db)]).toEqual(before)
  })

  it('has no third zone, and a question row is no answer', async () => {
    const morning = thread(account)
    const question = message(morning, 'USER', `${MORNING_MARK} XAUUSD`)
    const answer = message(morning, 'AI', MORNING, analysis(account))
    expect(await build(answer.id, 2)).toEqual({ ok: false, reason: 'NO_SCENARIO', detail: null })
    expect(await build(question.id)).toEqual({ ok: false, reason: 'NO_ANSWER', detail: null })
  })
})

describe('«ساخت #plan» on a chat scenario', () => {
  it('snaps the entry to the pack’s own figure within one tick, and carries the side, the trigger and Claude’s proposal', async () => {
    const read = await build(message(thread(account), 'AI', scenario('4003.26')).id)
    expect(read).toMatchObject({
      ok: true,
      facts: {
        direction: 'SHORT', entry: { source: 'PREV_DAY_HIGH', scaled: 400_325 }, refused_figure: null, trigger: 'کندل نزولی M5',
        proposal: { grade: 'B', why: 'روز رنج است.' }, chosen_grade: null, analysis_card_id: null,
      },
    })
  })

  it('lets nothing in that no bar of the pack holds — the figure is named back, the entry left his', async () => {
    expect(await build(message(thread(account), 'AI', scenario('4010.00')).id)).toMatchObject({ ok: true, facts: { entry: null, refused_figure: '4010.00' } })
  })

  it('reads no answer of another account, and an answer with no block offers nothing', async () => {
    const other = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 }))
    const theirs = message(thread(other), 'AI', scenario('4003.25'))
    expect(await build(theirs.id)).toEqual({ ok: false, reason: 'NO_ANSWER', detail: null })
    expect(await build(message(thread(account), 'AI', 'فقط مشاهده.').id)).toEqual({ ok: false, reason: 'NO_SCENARIO', detail: null })
  })
})

describe('when MetaTrader cannot be read', () => {
  it('says why, and gives no half-read pack', async () => {
    const answer = message(thread(account), 'AI', scenario('4003.25'))
    expect(await build(answer.id, 0, NO_BARS)).toMatchObject({ ok: false, reason: 'NO_BARS' })
    const unclocked = createAccount(temp.db, makeAccount({ mt5_account_number: 11_111 }))
    expect(await build(message(thread(unclocked), 'AI', scenario('4003.25')).id, 0, BARS, unclocked)).toMatchObject({ ok: false, reason: 'NO_LOGIN' })
  })
})

describe('the day read’s «ساخت #plan» offers', () => {
  it('names, per saved #analysis, the answer it came from and what it offers — and nothing for a card typed by hand with no scenario', () => {
    const cardId = analysis(account)
    const typed = analysis(account)
    const morning = thread(account)
    message(morning, 'USER', `${MORNING_MARK} XAUUSD`)
    const answer = message(morning, 'AI', MORNING, cardId)
    const cards = listCardsByDay(temp.db, account.id, DAY)

    const offers = dayAttachments(temp.db, account.id, cards).plan_offers
    expect(Object.keys(offers)).toEqual([cardId])
    expect(offers[cardId]).toMatchObject({ message_id: answer.id, offer: { holds: 'ZONES', symbol: 'XAUUSD', zones: [{ source: 'PREV_DAY_HIGH' }, { source: 'PREV_DAY_LOW' }] } })
    expect(offers[typed]).toBeUndefined()
  })

  /** UX-7 item 8 (D-843): the owner's case of 2026-10-31 — a correct block in a hand-written #analysis offered nothing. */
  it('offers «ساخت #plan» from a scenario he wrote in the card itself, by the same parser — and from no other kind', () => {
    const mine = handWritten(scenario('4003.26'))
    const note = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { id: newId(), day: DAY, body: scenario('4003.26') }), 'as-recorded').id
    const offers = dayAttachments(temp.db, account.id, listCardsByDay(temp.db, account.id, DAY)).plan_offers
    expect(offers[mine]).toMatchObject({ message_id: null, offer: { holds: 'SCENARIO', symbol: 'XAUUSD', scenario: { direction: 'SHORT', entry: '4003.26' } } })
    expect(offers[note]).toBeUndefined()
  })
})

describe('«ساخت #plan» on a scenario he wrote himself (UX-7 item 8)', () => {
  it('reads the card’s body as an answer is read — his grade his choice, never Claude’s proposal — and writes nothing', async () => {
    const mine = handWritten(scenario('4003.26'))
    const before = [listCardsByDay(temp.db, account.id, DAY), listAllAiMessages(temp.db)]
    expect(await buildCard(mine)).toMatchObject({
      ok: true,
      facts: { direction: 'SHORT', entry: { source: 'PREV_DAY_HIGH', scaled: 400_325 }, trigger: 'کندل نزولی M5', proposal: null, chosen_grade: 'B', analysis_card_id: mine },
    })
    expect([listCardsByDay(temp.db, account.id, DAY), listAllAiMessages(temp.db)]).toEqual(before)
  })

  it('reads no card of another account, no card of a kind that holds no scenario, and no card without one', async () => {
    const other = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 }))
    const theirs = createCard(temp.db, makeCardOfKind(other.id, CARD_KINDS.ANALYSIS, { id: newId(), day: DAY, body: scenario('4003.26') }), 'as-recorded').id
    const note = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { id: newId(), day: DAY, body: scenario('4003.26') }), 'as-recorded').id
    expect(await buildCard(theirs)).toEqual({ ok: false, reason: 'NO_ANSWER', detail: null })
    expect(await buildCard(note)).toEqual({ ok: false, reason: 'NO_ANSWER', detail: null })
    expect(await buildCard(handWritten('فقط مشاهده.'))).toEqual({ ok: false, reason: 'NO_SCENARIO', detail: null })
  })
})
