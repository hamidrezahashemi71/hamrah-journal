import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BackupSchema } from '../../shared/schemas/backup.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Signal, SignalsDayView } from '../../shared/schemas/signal.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreBackup } from '../backup/restore.ts'
import { createApp } from '../http/app.ts'
import { signalRoutes } from '../http/signal-routes.ts'
import { createAccount } from './accounts.ts'
import { listAllSignalPlans } from './signal-plans.ts'
import { addSignal, listAllSignals } from './signals.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **A #plan made from a shadow signal** (UX-11 item 29, migration 0080, D-1052): the plan's create carries the signal and
 * writes its link in the same transaction, or nothing — a second plan from one signal, another account's signal, an
 * unknown one or another kind is refused and no card is left; the day's list names the link; the plan destroyed for good
 * takes it; a backup carries it and a restore puts it back; the signal itself never changes. A refusal is the
 * repository's 400 with its sentence, as every `WriteRefused` is (`error-response.ts`).
 */
const DAY = '2026-11-20'
const AT = '2026-11-20T15:32:00+03:30'

let temp: TempDb
let app: ReturnType<typeof createApp>
let accountId: string
let other: string

const signalOf = (account: string, minute: number): Signal => ({
  id: testId('signal'), account_id: account, symbol: 'XAUUSD', signal_time: Date.UTC(2026, 10, 20, 12, minute) / 1000, broker_day: DAY, side: 'SHORT',
  e1_scaled: 358_250, sl_scaled: 359_150, tp_scaled: 356_000, atr_scaled: 150, price_scale: 100, broker_offset_minutes: 120,
  context_in_force: 'RANGE', news_blocked: 0, status: 'SHADOW', detected_at: '2026-11-20T13:32:05+03:30',
})

beforeEach(() => {
  temp = makeTempDb()
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(AT) })
  accountId = createAccount(temp.db, makeAccount({ name: 'His', mt5_account_number: 53_196_379 })).id
  other = createAccount(temp.db, makeAccount({ name: 'Other', mt5_account_number: 53_196_380 })).id
})
afterEach(() => { temp.cleanup() })

const post = (body: Record<string, unknown>) =>
  app.request('/api/cards', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day: DAY, occurred_at: AT, body: 'From the shadow signal of 15:31', ...body }) })
const planFrom = (signalId: string, account = accountId) => post({ account_id: account, kind: 'PLAN', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 358_250, signal_id: signalId })
const cards = (): number => (temp.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n
const dayView = async (): Promise<SignalsDayView> =>
  (await signalRoutes({ db: temp.db, readingOf: () => 'OK' }).request(`/accounts/${accountId}/days/${DAY}`)).json() as Promise<SignalsDayView>

describe('a #plan from a shadow signal (D-1052)', () => {
  it('writes the link with the plan, and the day\'s list names it — the signal unchanged', async () => {
    const signal = signalOf(accountId, 1)
    addSignal(temp.db, signal)
    const response = await planFrom(signal.id)
    expect(response.status, await response.clone().text()).toBe(201)
    const plan = (await response.json()) as Card
    expect(listAllSignalPlans(temp.db)).toEqual([{ signal_id: signal.id, card_id: plan.id, account_id: accountId, made_at: new Date(plan.created_at).toISOString() }])
    expect((await dayView()).plans).toEqual([{ signal_id: signal.id, card_id: plan.id }])
    expect(listAllSignals(temp.db)).toEqual([signal])
  })

  it('refuses a second plan from one signal, and leaves no card behind', async () => {
    const signal = signalOf(accountId, 2)
    addSignal(temp.db, signal)
    expect((await planFrom(signal.id)).status).toBe(201)
    const before = cards()
    const second = await planFrom(signal.id)
    expect(second.status).toBe(400)
    expect(await second.text()).toContain('already made')
    expect(cards()).toBe(before)
  })

  it('refuses another account\'s signal and an unknown one, and leaves no card behind', async () => {
    const theirs = signalOf(other, 3)
    addSignal(temp.db, theirs)
    const before = cards()
    expect((await planFrom(theirs.id)).status).toBe(400)
    expect((await planFrom(testId('nothing'))).status).toBe(400)
    expect(cards()).toBe(before)
    expect(listAllSignalPlans(temp.db)).toEqual([])
  })

  it('refuses a signal on another kind, and in a patch', async () => {
    const signal = signalOf(accountId, 4)
    addSignal(temp.db, signal)
    const before = cards()
    expect((await post({ account_id: accountId, kind: 'NOTE', signal_id: signal.id })).status).toBe(400)
    expect(cards()).toBe(before)
    const plan = (await (await planFrom(signal.id)).json()) as Card
    const patch = await app.request(`/api/cards/${plan.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ signal_id: signal.id }) })
    expect(patch.status).toBe(400)
  })

  it('goes with the plan destroyed for good, and the signal can make a plan again', async () => {
    const signal = signalOf(accountId, 5)
    addSignal(temp.db, signal)
    const plan = (await (await planFrom(signal.id)).json()) as Card
    temp.db.prepare('DELETE FROM cards WHERE id = ?').run(plan.id)
    expect(listAllSignalPlans(temp.db)).toEqual([])
    expect((await planFrom(signal.id)).status).toBe(201)
  })

  it('stays while the plan is in the bin, so its row still offers no second', async () => {
    const signal = signalOf(accountId, 6)
    addSignal(temp.db, signal)
    const plan = (await (await planFrom(signal.id)).json()) as Card
    expect((await app.request(`/api/cards/${plan.id}`, { method: 'DELETE' })).status).toBeLessThan(300)
    expect((await dayView()).plans).toEqual([{ signal_id: signal.id, card_id: plan.id }])
  })

  it('is carried by a backup and put back by a restore', async () => {
    const signal = signalOf(accountId, 7)
    addSignal(temp.db, signal)
    expect((await planFrom(signal.id)).status).toBe(201)
    const before = listAllSignalPlans(temp.db)
    const { backup } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, new Date(AT))
    const file = JSON.parse(fs.readFileSync(path.join(temp.backupsRoot, backup.name, 'journal.json'), 'utf8')) as { signal_plans?: unknown }
    expect(file.signal_plans).toEqual(before)
    temp.db.prepare('DELETE FROM signal_plans').run()
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, new Date(AT), backup.name)
    expect(listAllSignalPlans(temp.db)).toEqual(before)
  })

  it('is refused by a restore’s pre-flight, before anything is touched: twice, or naming what the file does not hold on its account', async () => {
    const signal = signalOf(accountId, 8)
    const spare = signalOf(accountId, 9) // a second signal of the account, linked to nothing
    addSignal(temp.db, signal)
    addSignal(temp.db, spare)
    expect((await planFrom(signal.id)).status).toBe(201)
    const plain = (await (await post({ account_id: accountId, kind: 'PLAN', symbol: 'XAUUSD', direction: 'SHORT' })).json()) as Card // a plan made from no signal
    const { backup } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, new Date(AT))
    const file = JSON.parse(fs.readFileSync(path.join(temp.backupsRoot, backup.name, 'journal.json'), 'utf8')) as Record<string, unknown>
    const rows = file.signal_plans as Record<string, unknown>[]
    expect(BackupSchema.safeParse(file).success).toBe(true)
    const refused = (signal_plans: Record<string, unknown>[]): boolean => !BackupSchema.safeParse({ ...file, signal_plans }).success
    expect(refused([...rows, ...rows.map((row) => ({ ...row, card_id: plain.id }))])).toBe(true) // a signal twice — both plans in the file, on its account
    expect(refused([...rows, ...rows.map((row) => ({ ...row, signal_id: spare.id }))])).toBe(true) // a plan twice — both signals in the file, on its account
    expect(refused(rows.map((row) => ({ ...row, signal_id: testId('no-such-signal') })))).toBe(true)
    expect(refused(rows.map((row) => ({ ...row, card_id: testId('no-such-plan') })))).toBe(true)
    expect(refused(rows.map((row) => ({ ...row, account_id: other })))).toBe(true) // neither the signal nor the plan is the other account's
  })
})
