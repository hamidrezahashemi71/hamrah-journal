import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { PlanConditionEventSchema } from '../../shared/schemas/plan-condition.ts'
import { openDb, type Db } from '../db/connection.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { addQualityLabel } from '../repository/ai-quality-labels.ts'
import { addAiMessage, addAiThread } from '../repository/ai-threads.ts'
import { addPlanConditionEvent } from '../repository/plan-condition-events.ts'
import { addSignal } from '../repository/signals.ts'
import { INSTANT, makeAccount, makeCard, makeTradeCard, POSITION, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportAnalytics } from './export.ts'

/**
 * **SIG-A engine's facts for STATS-1, in the export** (D-860): when each plan's invalidation fired, and the same instant
 * on each trade recorded from it — beside the trade's exit, "invalidated before exit" or "held". A plan whose rule never
 * fired is empty, never a guessed time.
 */
const DAY = '2026-10-06'
const owner = { by: 'owner' } as const
let temp: TempDb
let reader: Db | null
let root: string
beforeEach(() => {
  temp = makeTempDb()
  reader = null
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-siga-engine-analytics-'))
})
afterEach(() => {
  reader?.close()
  temp.cleanup()
  fs.rmSync(root, { recursive: true, force: true })
})

function rowsOf(folder: string, view: string): Record<string, string>[] {
  const [header, ...lines] = fs.readFileSync(path.join(folder, `${view}.csv`), 'utf8').split('\r\n').filter((line) => line !== '').map((line) => line.split(','))
  return lines.map((cells) => Object.fromEntries((header ?? []).map((name, index) => [name, cells[index] ?? '<missing>'])))
}

describe('the export’s condition columns', () => {
  it('carries when a plan was invalidated, on the plan and on its trade, and leaves a plan that held empty', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    const invalidated = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), owner)
    const held = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), owner)
    createCard(temp.db, makeTradeCard(account.id, { day: DAY, from_plan_card_id: invalidated.id }), owner)
    createCard(temp.db, makeTradeCard(account.id, { day: DAY, from_plan_card_id: held.id }), owner)
    const fired = Date.UTC(2026, 9, 6, 12, 15) / 1000 // the broker's 12:15 at +03:00 — 09:15Z
    addPlanConditionEvent(temp.db, PlanConditionEventSchema.parse({
      id: testId('event'), account_id: account.id, card_id: invalidated.id, symbol: 'XAUUSD', side: 'LONG', condition: 'INVALIDATION', invalidation_kind: 'M5_CLOSE_BEYOND',
      fired_time: fired, bar_time: fired - 300, level_scaled: 439_000, price_scaled: 438_900, price_scale: 100, broker_offset_minutes: 180, broker_day: DAY, detected_at: INSTANT,
    }))
    addPlanConditionEvent(temp.db, PlanConditionEventSchema.parse({
      id: testId('exit'), account_id: account.id, card_id: held.id, symbol: 'XAUUSD', side: 'LONG', condition: 'EXIT_BY_TIME', invalidation_kind: null,
      fired_time: fired + 3600, bar_time: null, level_scaled: null, price_scaled: null, price_scale: 100, broker_offset_minutes: 180, broker_day: DAY, detected_at: INSTANT,
    }))
    reader = openDb(temp.dbFile, { readonly: true })

    const { folder } = exportAnalytics({ db: reader, exportRoot: root, accountId: account.id, from: null, to: null, today: DAY, tempName: 'siga-engine' })
    const plans = rowsOf(folder, 'v_plans_enriched')
    expect(plans.find((row) => row.card_id === invalidated.id)?.invalidated_at).toBe('2026-10-06T09:15:00Z')
    expect(plans.find((row) => row.card_id === held.id)?.invalidated_at).toBe('')
    const trades = rowsOf(folder, 'v_trades_enriched')
    expect(trades.map((row) => row.plan_invalidated_at).sort()).toEqual(['', '2026-10-06T09:15:00Z'])
  })

  it('carries each signal as kept, and the blind label on signals and plans — empty where none was written', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: 96_938 }))
    const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), owner)
    const unlabelled = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), owner)
    const signalId = testId('signal')
    addSignal(temp.db, {
      id: signalId, account_id: account.id, symbol: 'XAUUSD', signal_time: Date.UTC(2026, 9, 6, 12, 15) / 1000, broker_day: DAY, side: 'LONG', e1_scaled: 4_155_155,
      sl_scaled: 4_148_005, tp_scaled: 4_169_455, atr_scaled: 3_210, price_scale: 1000, broker_offset_minutes: 180, context_in_force: 'UP', news_blocked: null, status: 'SHADOW', detected_at: INSTANT,
    })
    const thread = addAiThread(temp.db, { id: testId('thread'), account_id: account.id, broker_day: DAY, created_at: INSTANT })
    const message = addAiMessage(temp.db, {
      id: testId('answer'), thread_id: thread.id, role: 'AI', body: 'x', image_count: 0, gate: 'EVENING', model: 'claude-sonnet-5-5', input_tokens: 900, output_tokens: 90, outcome: 'ANSWERED', saved_card_id: null, created_at: INSTANT,
    })
    const label = (over: { signal_id: string | null; card_id: string | null; label: 'HIGH' | 'LOW'; why: string }) => addQualityLabel(temp.db, { id: testId('label'), account_id: account.id, broker_day: DAY, message_id: message.id, labelled_at: INSTANT, ...over })
    label({ signal_id: signalId, card_id: null, label: 'HIGH', why: 'هم‌جهت با ترند صعودی' })
    label({ signal_id: null, card_id: plan.id, label: 'LOW', why: 'ورود وسط رنج' })
    reader = openDb(temp.dbFile, { readonly: true })

    const { folder, rows } = exportAnalytics({ db: reader, exportRoot: root, accountId: account.id, from: null, to: null, today: DAY, tempName: 'siga-engine-labels' })
    expect(rows.v_signals).toBe(1)
    expect(rowsOf(folder, 'v_signals')[0]).toMatchObject({
      signal_id: signalId, journal_day: DAY, side: 'LONG', signal_time: '2026-10-06T12:15', e1: '4155.155', sl: '4148.005', tp: '4169.455', atr: '3.210',
      context_in_force: 'UP', news_blocked: '', status: 'SHADOW', ai_label: 'HIGH', ai_label_why: 'هم‌جهت با ترند صعودی',
    })
    const plans = rowsOf(folder, 'v_plans_enriched')
    expect(plans.find((row) => row.card_id === plan.id)).toMatchObject({ ai_label: 'LOW', ai_label_why: 'ورود وسط رنج' })
    expect(plans.find((row) => row.card_id === unlabelled.id)).toMatchObject({ ai_label: '', ai_label_why: '' })
  })
})
