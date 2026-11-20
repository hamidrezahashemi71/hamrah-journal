import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { AiQualityLabel } from '../../shared/schemas/ai-quality-label.ts'
import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { PlanConditionEvent } from '../../shared/schemas/plan-condition.ts'
import { createAccount } from '../repository/accounts.ts'
import { addAiMessage, addAiThread } from '../repository/ai-threads.ts'
import { addQualityLabel, listAllQualityLabels } from '../repository/ai-quality-labels.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { addPlanConditionEvent, listAllPlanConditionEvents } from '../repository/plan-condition-events.ts'
import { addSignal } from '../repository/signals.ts'
import { makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { exportJournal, takeBackup } from './export.ts'
import { restoreBackup } from './restore.ts'

/**
 * **0053 across a backup and a restore** (SIG-A engine, D-860): what a plan's rules met, and a label written once from
 * what was known before entry, go with their account — a backup that left them out would lose them at the first
 * restore, and neither can be had again. A file from before 0053 holds neither, and restores with neither.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const NOW = new Date('2026-10-31T19:00:00+03:30')
const DAY = '2026-10-31'
const minute = (hour: number, at: number): number => Date.UTC(2026, 9, 31, hour, at) / 1000

function journal() {
  const account = createAccount(temp.db, makeAccount({ mt5_account_number: 96_938 }))
  const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: DAY, symbol: 'XAUUSD', direction: 'LONG' }), BY_OWNER)
  const signalId = testId('signal')
  addSignal(temp.db, {
    id: signalId, account_id: account.id, symbol: 'XAUUSD', signal_time: minute(10, 51), broker_day: DAY, side: 'LONG', e1_scaled: 4_161_815, sl_scaled: 4_155_245,
    tp_scaled: 4_174_954, atr_scaled: 6_570, price_scale: 1000, broker_offset_minutes: 120, context_in_force: 'NONE', news_blocked: null, status: 'SHADOW', detected_at: '2026-10-31T12:23:05+03:30',
  })
  const thread = addAiThread(temp.db, { id: testId('thread'), account_id: account.id, broker_day: DAY, created_at: '2026-10-31T18:30:00+03:30' })
  const answer = addAiMessage(temp.db, {
    id: testId('answer'), thread_id: thread.id, role: 'AI', body: '```quality\n{"quality":[]}\n```', image_count: 0, gate: 'EVENING', model: 'claude-sonnet-5-5',
    input_tokens: 1_200, output_tokens: 140, outcome: 'ANSWERED', saved_card_id: null, created_at: '2026-10-31T18:31:00+03:30',
  })
  const fired = minute(12, 15)
  const events: PlanConditionEvent[] = [
    { id: testId('event'), account_id: account.id, card_id: plan.id, symbol: 'XAUUSD', side: 'LONG', condition: 'INVALIDATION', invalidation_kind: 'M5_CLOSE_BEYOND', fired_time: fired,
      bar_time: fired - 300, level_scaled: 4_151_000, price_scaled: 4_150_005, price_scale: 1000, broker_offset_minutes: 120, broker_day: DAY, detected_at: '2026-10-31T13:45:05+03:30', cancel_when: null },
    { id: testId('event'), account_id: account.id, card_id: plan.id, symbol: 'XAUUSD', side: 'LONG', condition: 'EXIT_BY_TIME', invalidation_kind: null, fired_time: minute(18, 0),
      bar_time: null, level_scaled: null, price_scaled: null, price_scale: 1000, broker_offset_minutes: 120, broker_day: DAY, detected_at: '2026-10-31T19:30:05+03:30', cancel_when: null },
  ]
  for (const event of events) expect(addPlanConditionEvent(temp.db, event)).toBe(true)
  const labels: AiQualityLabel[] = [
    { id: testId('label'), account_id: account.id, broker_day: DAY, signal_id: signalId, card_id: null, label: 'HIGH', why: 'هم‌جهت با ترند و دور از خبر.', message_id: answer.id, labelled_at: '2026-10-31T18:31:00+03:30' },
    { id: testId('label'), account_id: account.id, broker_day: DAY, signal_id: null, card_id: plan.id, label: 'LOW', why: 'ورود وسط رنج.', message_id: answer.id, labelled_at: '2026-10-31T18:31:00+03:30' },
  ]
  for (const label of labels) expect(addQualityLabel(temp.db, label)).toBe(true)
  const backUp = () => takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW).backup
  const restore = (name: string) => restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW, name)
  return { account, plan, events, labels, backUp, restore }
}

describe('0053 across a restore', () => {
  it('is carried by a backup, in the order written', () => {
    const { events, labels } = journal()
    const backup = exportJournal(temp.db, NOW)
    expect(backup.plan_condition_events).toEqual(events)
    expect(backup.ai_quality_labels).toEqual(labels)
  })

  it('comes back exactly: a rule that fired after the backup is gone, every field of the others as it was', () => {
    const { events, labels, plan, account, backUp, restore } = journal()
    const { name } = backUp()
    addPlanConditionEvent(temp.db, { ...events[1] as PlanConditionEvent, id: testId('later'), condition: 'ONE_R', level_scaled: 4_158_000, price_scaled: 4_158_325, account_id: account.id, card_id: plan.id })

    restore(name)

    expect(listAllPlanConditionEvents(temp.db)).toEqual(events)
    expect(listAllQualityLabels(temp.db)).toEqual(labels)
    expect(temp.db.pragma('foreign_key_check')).toEqual([])
  })

  it('restores a backup from before 0053 with neither', () => {
    const { backUp, restore } = journal()
    const stored = backUp()
    const file = path.join(stored.directory, 'journal.json')
    const { plan_condition_events, ai_quality_labels, ...before0053 } = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>
    expect([(plan_condition_events as unknown[]).length, (ai_quality_labels as unknown[]).length]).toEqual([2, 2])
    expect(BackupSchema.safeParse(before0053).success).toBe(true)
    fs.writeFileSync(file, JSON.stringify(before0053))

    restore(stored.name)

    expect([listAllPlanConditionEvents(temp.db), listAllQualityLabels(temp.db)]).toEqual([[], []])
  })

  it('refuses a file with an id twice, a rule twice, two labels on one thing, or one about what it does not hold', () => {
    journal()
    const backup = exportJournal(temp.db, NOW)
    const [event] = backup.plan_condition_events ?? []
    const [onSignal, onPlan] = backup.ai_quality_labels ?? []
    if (event === undefined || onSignal === undefined || onPlan === undefined) throw new Error('the journal above holds them')
    const refused = (over: Record<string, unknown>): boolean => !BackupSchema.safeParse({ ...backup, ...over }).success
    expect(refused({ plan_condition_events: [event, event] })).toBe(true)
    expect(refused({ plan_condition_events: [event, { ...event, id: testId('twin') }] })).toBe(true)
    expect(refused({ plan_condition_events: [{ ...event, card_id: testId('ghost') }] })).toBe(true)
    expect(refused({ ai_quality_labels: [onSignal, { ...onSignal, id: testId('twin') }] })).toBe(true)
    expect(refused({ ai_quality_labels: [onPlan, { ...onPlan, id: testId('twin') }] })).toBe(true)
    expect(refused({ ai_quality_labels: [{ ...onSignal, signal_id: testId('ghost') }] })).toBe(true)
    expect(refused({ ai_quality_labels: [{ ...onPlan, message_id: testId('ghost') }] })).toBe(true)
    expect(refused({})).toBe(false)
  })
})
