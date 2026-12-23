import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { QUALITY_MARK } from '../../shared/ai/quality.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import type { PlanSources } from '../../shared/schemas/plan-sources.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import { qualityPack } from '../domain/ai/quality-pack.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllQualityLabels } from '../repository/ai-quality-labels.ts'
import { aiThreadFor, listAiMessages, listAllAiMessages, qualityAsked, tokensUsed } from '../repository/ai-threads.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, updateCard } from '../repository/cards.ts'
import { addDayContext } from '../repository/day-contexts.ts'
import { addDayEnd, deleteDayEnd } from '../repository/day-ends.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { addPlanConditionEvent } from '../repository/plan-condition-events.ts'
import { addSignal } from '../repository/signals.ts'
import { makeAccount, makeCardOfKind, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { AiClient, AiResult } from './client.ts'
import type { EveningDeps } from './evening.ts'
import { createEveningPass } from './evening-pass.ts'
import { createAiKeyStore } from './key-store.ts'
import { makeQualityLabels, QUALITY_ANSWER_TOKENS } from './quality.ts'
import { qualityInput } from './quality-input.ts'

/**
 * **The blind quality call against a fake Claude** (SIG-A engine, D-860; the owner's ruling: from what was known before
 * entry) — nothing here spends. The pack and the judge are pure and tested apart; this file holds the steps around them:
 * the pack's blindness against a whole day of outcomes, the gates and the session's end, the first label kept, the
 * silence of the record, and its place after the draft.
 *
 * Red-proofs, each run against this file alone: the plan read as it stands instead of its revision 0 (the blindness case
 * saw the moved stop); the session check removed (the 15:12 case ran); the labelled filter dropped (the second call asked
 * again); the `listAiMessages` filter removed (the record showed in the thread); the six PLAN-3 columns read from revision
 * 0 again, which never holds them (the built plan's line lost its family and rules, D-932) — each turned a case below red.
 */
const KEY = 'sk-ant-api03-SENTINEL0000aaaa1111bbbb2222cccc3333'
const LOGIN = 96_938
const OFFSET = 120
const DAY = '2026-10-28'
/** A broker time on DAY, as the instant it is: the broker's clock is UTC+2 here. */
const atBroker = (hour: number, minute: number): Date => new Date(Date.UTC(2026, 9, 28, hour, minute) - OFFSET * 60_000)
const brokerUnix = (hour: number, minute: number): number => Date.UTC(2026, 9, 28, hour, minute) / 1000

let temp: TempDb
let ids: number
let account: Account
let now: Date
let position: number | undefined
let script: { tokens: number; result: AiResult }
let calls: { counted: number; streamed: number; texts: string[] }
let plan: Card
let signal: Signal

const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`

const fake: AiClient = {
  countTokens(key, request) {
    expect(key).toBe(KEY)
    calls.counted += 1
    calls.texts.push(JSON.stringify(request.turns))
    return Promise.resolve({ ok: true, tokens: script.tokens })
  },
  stream(key, request) {
    expect(key).toBe(KEY)
    expect(request.maxTokens).toBe(QUALITY_ANSWER_TOKENS)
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
const answer = (quality: readonly { ref: string; label: string; why: string }[]): AiResult => ({
  ok: true, inputTokens: 1_100, outputTokens: 180, text: `\`\`\`quality\n${JSON.stringify({ quality })}\n\`\`\``,
})

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  now = atBroker(16, 0)
  position = 0
  calls = { counted: 0, streamed: 0, texts: [] }
  account = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN }))
  temp.db.prepare("UPDATE instruments SET price_scale = 1000 WHERE account_id = ? AND symbol = 'XAUUSD'").run(account.id)
  recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: DAY, offset_minutes: OFFSET, measured_at: `${DAY}T07:00:00+03:30` })
  saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020 }, `${DAY}T07:01:00+03:30`)
  createAiKeyStore(path.join(temp.dataRoot, 'secrets')).write({ key: KEY, expires_on: '2026-11-20' })
  addDayContext(temp.db, { id: newId(), account_id: account.id, day: DAY, context: 'UP', set_at: `${DAY}T10:00:00+03:30`, source: 'OWNER', note: '', symbol: 'XAUUSD' })
  signal = {
    id: newId(), account_id: account.id, symbol: 'XAUUSD', signal_time: brokerUnix(10, 51), broker_day: DAY, side: 'LONG', e1_scaled: 4_161_815, sl_scaled: 4_155_245,
    tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: OFFSET, context_in_force: 'UP', news_blocked: 0, status: 'SHADOW', detected_at: `${DAY}T12:23:05+03:30`,
  }
  addSignal(temp.db, signal)
  plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
    id: newId(), day: DAY, occurred_at: `${DAY}T11:30:00+03:30`, created_at: '2026-10-28T08:00:00.000Z', symbol: 'XAUUSD', direction: 'LONG',
    entry_price_scaled: 4_153_000, stop_price_scaled: 4_148_000, target_price_scaled: 4_170_000, grade: 'A',
  }), BY_OWNER)
  addDayEnd(temp.db, { id: newId(), account_id: account.id, broker_day: DAY, ended_at: '2026-10-28T13:30:00.000Z', ended_by: 'MANUAL', end_note: null })
  script = { tokens: 1_100, result: answer([{ ref: 'S1', label: 'high', why: 'هم‌جهت با ترند صعودی.' }, { ref: 'P1', label: 'low', why: 'ورود 4153.000 وسط رنج است.' }]) }
})
afterEach(() => { temp.cleanup() })

describe('the context a plan was saved under (UX-10B, D-1019)', () => {
  it('is the call in force for a typed plan, and the 09:30 reference for a prep level’s, whose grade was given on it', () => {
    const adopted = `${DAY}T10:30:00+03:30`
    addDayContext(temp.db, { id: newId(), account_id: account.id, day: DAY, context: 'DOWN', set_at: adopted, source: 'RECHECK', measured_at: adopted, note: '', symbol: 'XAUUSD' })
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      id: newId(), day: DAY, occurred_at: `${DAY}T11:30:00+03:30`, created_at: '2026-10-28T08:00:00.000Z', symbol: 'XAUUSD', direction: 'LONG',
      entry_price_scaled: 4_160_000, stop_price_scaled: 4_155_000, target_price_scaled: 4_175_000, grade: 'A', trigger_required: 1,
    }), BY_OWNER)
    const lines = qualityPack(qualityInput(temp.db, account.id, DAY, OFFSET)).text.split('\n')
    expect(lines.find((row) => row.includes('entry 4153.000'))).toContain('context in force: down')
    expect(lines.find((row) => row.includes('entry 4160.000'))).toContain('context in force: up')
  })
})

describe('the pack is blind', () => {
  it('to everything after entry: a fill, a result, a rule that fired, a moved stop and a regrade leave it byte for byte the same', () => {
    const before = qualityPack(qualityInput(temp.db, account.id, DAY, OFFSET)).text
    expect(before).toContain('S1 · XAUUSD buy · signal bar 10:51 · E1 4161.815')
    expect(before).toContain('P1 · XAUUSD buy · written 10:00 · entry 4153.000 · stop 4148.000 · target 4170.000 · grade A · context in force: up')

    const trade = createCard(temp.db, makeTradeCard(account.id, { day: DAY, from_plan_card_id: plan.id, symbol: 'XAUUSD', entry_price_scaled: 4_153_200, stop_price_scaled: 4_148_000, target_price_scaled: 4_170_000 }), BY_OWNER)
    createCard(temp.db, makeResultCard(account.id, { day: DAY, settles_card_id: trade.id, loss_minor: 5_000 }), BY_OWNER)
    addPlanConditionEvent(temp.db, {
      id: newId(), account_id: account.id, card_id: plan.id, symbol: 'XAUUSD', side: 'LONG', condition: 'INVALIDATION', invalidation_kind: 'M5_CLOSE_BEYOND', fired_time: brokerUnix(12, 15),
      bar_time: brokerUnix(12, 10), level_scaled: 4_151_000, price_scaled: 4_150_005, price_scale: 1000, broker_offset_minutes: OFFSET, broker_day: DAY, detected_at: `${DAY}T13:45:05+03:30`, cancel_when: null,
    })
    updateCard(temp.db, plan.id, { stop_price_scaled: 4_146_000, grade: 'C' }, `${DAY}T15:00:00+03:30`, BY_OWNER)
    addDayContext(temp.db, { id: newId(), account_id: account.id, day: DAY, context: 'RANGE', set_at: `${DAY}T15:00:00+03:30`, source: 'OWNER', note: '', symbol: 'XAUUSD' })

    expect(qualityPack(qualityInput(temp.db, account.id, DAY, OFFSET)).text).toBe(before)
  })

  it('carries what «ساخت #plan» wrote with a plan — from its row, where it is written once — none of it once a side change cleared it, and its invalidation as first saved', () => {
    // PLAN-3's derivation of a LONG on yesterday's low at 4153.000, its structure 3.000 below (`assertPlanBuildIsWhole`).
    const sources: PlanSources = {
      symbol: 'XAUUSD', direction: 'LONG', atr_scaled: 6_570, family: 'SP2L', level: { source: 'PREV_DAY_LOW', scaled: 4_153_000 }, structure_scaled: 4_150_000,
      stop: null, target: null, lots_hundredths: null, grade: { rule: 'B', reason: 'RANGE' }, proposal: null,
    }
    const built = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      id: newId(), day: DAY, occurred_at: `${DAY}T12:30:00+03:30`, created_at: '2026-10-28T09:00:00.000Z', symbol: 'XAUUSD', direction: 'LONG',
      entry_price_scaled: 4_153_000, stop_price_scaled: 4_148_000, target_price_scaled: 4_170_000, grade: 'B', plan_sources: sources,
      invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 4_150_000, at_1r_action: 'PARTIAL_BREAKEVEN', leg2_condition: 'FRESH_M5_SIGNAL', exit_by_minute: 1_020,
    }), BY_OWNER)
    const line = (): string | undefined => qualityPack(qualityInput(temp.db, account.id, DAY, OFFSET)).text.split('\n').find((row) => row.startsWith('P2 '))
    expect(line()).toBe('P2 · XAUUSD buy · written 11:00 · entry 4153.000 · stop 4148.000 · target 4170.000 · grade B · context in force: up · setup family SP2L · '
      + 'invalidation: an M5 close beyond 4150.000 · at 1R: partial, then break-even · leg 2: only on a fresh M5 signal in direction · out by 17:00 his clock')

    // Turned to the other side after the save: the derivation is cleared (`clearBuild`), and nothing is left to say of it;
    // his invalidation, a LONG's, must go in the same save (PLAN-CANCEL-1A) — and the pack still reads it as first saved.
    updateCard(temp.db, built.id, { direction: 'SHORT', stop_price_scaled: 4_158_000, target_price_scaled: 4_140_000, invalidation_kind: null, invalidation_level_scaled: null }, `${DAY}T15:00:00+03:30`, BY_OWNER)
    expect(line()).toBe('P2 · XAUUSD buy · written 11:00 · entry 4153.000 · stop 4148.000 · target 4170.000 · grade B · context in force: up · invalidation: an M5 close beyond 4150.000')
  })
})

describe('which plans', () => {
  it('those saved in the broker day — one after his midnight too — and none whose first values only a restore supplied', () => {
    // The broker's 23:45 (UTC+2) is his 01:15 on the 29th: filed under his next day, saved in this broker day.
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, {
      id: newId(), day: '2026-10-29', occurred_at: '2026-10-29T01:15:00+03:30', created_at: '2026-10-28T21:45:00.000Z', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 4_166_000,
      stop_price_scaled: 4_170_000, target_price_scaled: 4_150_000,
    }), BY_OWNER)
    const restored = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { id: newId(), day: DAY, created_at: '2026-10-28T09:00:00.000Z', symbol: 'XAUUSD', direction: 'LONG' }), 'as-recorded')
    temp.db.prepare("INSERT INTO card_revisions (card_id, at, actor, changes, images_added, images_removed, seq) VALUES (?, '2026-10-28T09:00:00.000Z', 'restore', '[]', '[]', '[]', 0)").run(restored.id)
    const pack = qualityPack(qualityInput(temp.db, account.id, DAY, OFFSET))
    expect(pack.items.map((item) => item.card_id).filter((id) => id !== null)).toEqual([plan.id, expect.any(String)])
    expect(pack.text).toContain('P2 · XAUUSD sell · written 23:45 · entry 4166.000')
    expect(pack.items.some((item) => item.card_id === restored.id)).toBe(false)
  })
})

describe('the call', () => {
  it('keeps a label on each item it names, charges the answer, and leaves the thread, the history and day.md silent', async () => {
    expect(await makeQualityLabels(deps(), account)).toEqual({ state: 'labelled', labels: 2 })
    expect(listAllQualityLabels(temp.db).map((label) => [label.signal_id ?? label.card_id, label.label, label.why])).toEqual([
      [signal.id, 'HIGH', 'هم‌جهت با ترند صعودی.'], [plan.id, 'LOW', 'ورود 4153.000 وسط رنج است.'],
    ])
    const [mark, kept] = listAllAiMessages(temp.db)
    expect(mark).toMatchObject({ role: 'USER', body: QUALITY_MARK, gate: 'EVENING' })
    expect(kept).toMatchObject({ role: 'AI', outcome: 'ANSWERED', input_tokens: 1_100, output_tokens: 180 })
    expect(tokensUsed(temp.db, account.id, DAY)).toBe(1_280)
    expect(listAiMessages(temp.db, aiThreadFor(temp.db, account.id, DAY, newId, `${DAY}T18:00:00+03:30`).id)).toEqual([])
    expect(qualityAsked(temp.db, account.id, DAY)).toBe(true)
    // Never alerted: no alert row, no push, no Telegram send (the owner's "stored, never alerted").
    expect(temp.db.prepare('SELECT (SELECT COUNT(*) FROM alert_events) AS a, (SELECT COUNT(*) FROM alert_pushes) AS p, (SELECT COUNT(*) FROM telegram_sends) AS t').get()).toEqual({ a: 0, p: 0, t: 0 })
  })

  it('is never made before the session ends at 15:13 broker — nor before «پایان روز», with a position open, or in the simulator', async () => {
    now = atBroker(15, 12)
    expect(await makeQualityLabels(deps(), account)).toEqual({ state: 'refused', reason: 'SESSION' })
    now = atBroker(16, 0)
    position = 1
    expect(await makeQualityLabels(deps(), account)).toEqual({ state: 'refused', reason: 'POSITION' })
    position = 0
    expect(await makeQualityLabels(deps({ sim: true }), account)).toEqual({ state: 'refused', reason: 'SIM' })
    deleteDayEnd(temp.db, account.id, DAY)
    expect(await makeQualityLabels(deps(), account)).toEqual({ state: 'refused', reason: 'NOT_ENDED' })
    expect(calls.counted + calls.streamed).toBe(0)
    expect(listAllAiMessages(temp.db)).toEqual([])
  })

  it('runs at 15:13 broker', async () => {
    now = atBroker(15, 13)
    expect(await makeQualityLabels(deps(), account)).toMatchObject({ state: 'labelled' })
  })

  it('keeps the first label: a later call asks only about what is still unlabelled, and with nothing left, does not call', async () => {
    await makeQualityLabels(deps(), account)
    expect(await makeQualityLabels(deps(), account)).toEqual({ state: 'refused', reason: 'NOTHING' })
    expect(calls.counted).toBe(1)
    const later = { ...signal, id: newId(), signal_time: brokerUnix(14, 30) }
    addSignal(temp.db, later)
    script = { tokens: 900, result: answer([{ ref: 'S1', label: 'low', why: 'خلاف زمینه نیست ولی دیر است.' }]) }
    expect(await makeQualityLabels(deps(), account)).toEqual({ state: 'labelled', labels: 1 })
    expect(calls.texts.at(-1)).toContain('signal bar 14:30')
    expect(calls.texts.at(-1)).not.toContain('signal bar 10:51')
    expect(listAllQualityLabels(temp.db).filter((label) => label.signal_id === signal.id).map((label) => label.label)).toEqual(['HIGH'])
  })

  it('keeps no label from an answer with a figure the pack does not print — the tokens still charged', async () => {
    script = { tokens: 1_100, result: answer([{ ref: 'S1', label: 'high', why: 'هدف 4200 در دسترس است.' }]) }
    expect(await makeQualityLabels(deps(), account)).toEqual({ state: 'refused', reason: 'INVENTED' })
    expect(listAllQualityLabels(temp.db)).toEqual([])
    expect(listAllAiMessages(temp.db).at(-1)).toMatchObject({ outcome: 'FAILED', output_tokens: 180 })
  })

  it('does not run when its answer would not fit whole in the day\'s budget', async () => {
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020, ai_daily_budget_tokens: 2_000 }, `${DAY}T07:02:00+03:30`)
    expect(await makeQualityLabels(deps(), account)).toEqual({ state: 'refused', reason: 'BUDGET_SHORT' })
    expect(calls.streamed).toBe(0)
  })
})

describe('the evening pass', () => {
  const settled = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 20) })

  it('makes it once, after the day\'s draft was tried — never before, never twice', async () => {
    const shared = deps()
    const pass = createEveningPass({ ...shared, client: { ...fake, stream: (key, request, onText) => (request.maxTokens === QUALITY_ANSWER_TOKENS ? fake.stream(key, request, onText) : Promise.resolve({ ok: false, failure: 'OTHER', text: '', inputTokens: 10, outputTokens: 0 })) } })
    pass.tick(now)
    await settled()
    expect([calls.streamed, qualityAsked(temp.db, account.id, DAY)]).toEqual([0, false]) // the draft's turn
    pass.tick(now)
    await settled()
    expect([calls.streamed, qualityAsked(temp.db, account.id, DAY)]).toEqual([1, true])
    addSignal(temp.db, { ...signal, id: newId(), signal_time: brokerUnix(14, 30) }) // something new to label: still not asked again today
    pass.tick(now)
    await settled()
    expect(calls.streamed).toBe(1)
  })
})
