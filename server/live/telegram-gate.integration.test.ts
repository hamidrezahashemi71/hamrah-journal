import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Account } from '../../shared/schemas/account.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { TelegramSettings } from '../../shared/schemas/telegram-settings.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { createAccount } from '../repository/accounts.ts'
import { countAlerts, recordAlert } from '../repository/alert-events.ts'
import { listAllPushes } from '../repository/alert-pushes.ts'
import { saveTelegramPrefs } from '../repository/telegram-prefs.ts'
import { listAllTelegramSends } from '../repository/telegram-sends.ts'
import { listAllTelegramSkips, muteToday, unmuteToday } from '../repository/telegram-skips.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAppLanguageStore } from './app-language.ts'
import { createDelivery } from './deliver.ts'
import { createNotifyFiles } from './notify-files.ts'
import { createTelegramDelivery, type TelegramDelivery } from './telegram-delivery.ts'
import { createTelegramStore, type SendOutcome } from './telegram.ts'
import { telegramRoutes } from '../http/telegram-routes.ts'

/**
 * **The Telegram gate inside the tick** (FIELD-1C, D-586): his mutes skip the Telegram send and nothing else, a mute for
 * today ends with its broker day, a repeat inside the window is skipped unless its figure changed, level 3 always goes,
 * and nothing skipped is ever back-filled. Every skip is a row, never a silence.
 */
const TOKEN = '123456789:AAHsecretSECRETsecretSECRETsecret_xyZ9'
const SETTINGS: TelegramSettings = { token: TOKEN, chat_id: '987654321', proxy_url: null, levels: [2, 3], language: 'en' }
const START = Date.parse('2026-10-18T12:00:00+03:30')

let temp: TempDb
let account: Account
let accountId: string
let clock: number
let delivery: TelegramDelivery
const send = vi.fn<(settings: TelegramSettings, text: string) => Promise<SendOutcome>>(() => Promise.resolve({ ok: true }))
const settle = async (): Promise<void> => { await new Promise((resolve) => { setImmediate(resolve) }) }
const now = (): Date => new Date(clock)
const pass = (minutes: number): void => void (clock += minutes * 60_000)

beforeEach(() => {
  temp = makeTempDb()
  const store = createTelegramStore(path.join(temp.dataRoot, 'secrets'))
  store.write(SETTINGS)
  account = createAccount(temp.db, makeAccount({ mt5_account_number: 96_938 }))
  accountId = account.id
  clock = START
  send.mockClear()
  delivery = createTelegramDelivery({ db: temp.db, store, send, appLanguage: createAppLanguageStore(temp.dataRoot), now, report: () => undefined })
})
afterEach(() => { temp.cleanup() })

/** R13a as the owner's screenshot had it: the account's, the same lock level each time — a new step every minute. */
let step = 0
function fire(over: Partial<AlertEvent> = {}): AlertEvent {
  step += 1
  const alert: AlertEvent = {
    id: testId('alert'), account_id: accountId, rule: 'R13a', level: 2, subject: '', step, broker_day: '2026-10-18',
    broker_time: '2026-10-18T11:30:00', day: '2026-10-18', occurred_at: nowIsoWithOffset(now()),
    measured: { secured_minor: 90_000 + step, lock_level_minor: 100_000, open_positions: 1 }, ...over,
  }
  expect(recordAlert(temp.db, alert)).toBe(true)
  return alert
}
const tick = async (fired: AlertEvent[]): Promise<void> => {
  delivery.deliver({ fired, now: now() })
  await settle()
}
const skips = (): string[] => listAllTelegramSkips(temp.db).map((skip) => skip.reason)

describe('a repeat', () => {
  it('goes once in the window — a figure the message does not carry (secured) is not a change', async () => {
    await tick([fire()])
    pass(1)
    await tick([fire()])
    pass(1)
    await tick([fire()])
    expect(send).toHaveBeenCalledTimes(1)
    expect(skips()).toEqual(['repeat', 'repeat'])
  })

  it('goes again at exactly N minutes after the last one sent', async () => {
    saveTelegramPrefs(temp.db, { muted_rules: [], repeat_minutes: 10 }, nowIsoWithOffset(now()))
    await tick([fire()])
    pass(9)
    await tick([fire()])
    pass(1)
    await tick([fire()])
    expect(send).toHaveBeenCalledTimes(2)
    expect(skips()).toEqual(['repeat'])
  })

  it('goes inside the window when the figure in the message changed', async () => {
    await tick([fire()])
    pass(1)
    await tick([fire({ measured: { secured_minor: 1, lock_level_minor: 120_000, open_positions: 1 } })])
    expect(send).toHaveBeenCalledTimes(2)
    expect(skips()).toEqual([])
  })

  it('of the same key twice in one tick: the second is held back', async () => {
    await tick([fire(), fire()])
    expect(listAllTelegramSends(temp.db)).toHaveLength(1)
    expect(skips()).toEqual(['repeat'])
  })

  it('is measured per subject: another position is another key', async () => {
    await tick([fire({ rule: 'R3', subject: 'POSITION:1', measured: {} })])
    await tick([fire({ rule: 'R3', subject: 'POSITION:2', measured: {} })])
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('of level 3 always goes', async () => {
    await tick([fire({ level: 3 })])
    pass(1)
    await tick([fire({ level: 3 })])
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('after a send that failed is not held back: the failure was no message', async () => {
    send.mockResolvedValueOnce({ ok: false, error: 'Telegram answered 502' }).mockResolvedValueOnce({ ok: false, error: 'Telegram answered 502' })
    await tick([fire()])
    clock += 10_000
    await tick([])
    expect(listAllTelegramSends(temp.db).map((row) => row.state)).toEqual(['failed'])
    pass(1)
    await tick([fire()])
    expect(listAllTelegramSends(temp.db).map((row) => row.state).sort()).toEqual(['failed', 'sent'])
    expect(skips()).toEqual([])
  })

  it('with N = 0 always goes', async () => {
    saveTelegramPrefs(temp.db, { muted_rules: [], repeat_minutes: 0 }, nowIsoWithOffset(now()))
    await tick([fire()])
    pass(1)
    await tick([fire()])
    expect(send).toHaveBeenCalledTimes(2)
  })
})

describe('his mutes', () => {
  it('a rule muted in Settings is never sent, at any level — and only skipped', async () => {
    saveTelegramPrefs(temp.db, { muted_rules: ['R13a'], repeat_minutes: 30 }, nowIsoWithOffset(now()))
    await tick([fire(), fire({ level: 3 })])
    expect(send).not.toHaveBeenCalled()
    expect(skips()).toEqual(['muted', 'muted'])
    expect(countAlerts(temp.db, accountId)).toBe(2)
  })

  it('a line muted for today holds until its broker day ends, and its undo lets the next one go', async () => {
    const first = fire()
    muteToday(temp.db, first, nowIsoWithOffset(now()))
    await tick([first])
    pass(40)
    await tick([fire()])
    expect(send).not.toHaveBeenCalled()
    // The next broker day: the mute no longer matches anything.
    await tick([fire({ broker_day: '2026-10-19', broker_time: '2026-10-19T00:00:05' })])
    expect(send).toHaveBeenCalledTimes(1)

    unmuteToday(temp.db, first)
    pass(40)
    await tick([fire()])
    expect(send).toHaveBeenCalledTimes(2)
    expect(skips()).toEqual(['muted-today', 'muted-today'])
  })

  it('a skipped alert is never back-filled by a later tick, nor by a restart', async () => {
    saveTelegramPrefs(temp.db, { muted_rules: ['R13a'], repeat_minutes: 30 }, nowIsoWithOffset(now()))
    await tick([fire()])
    saveTelegramPrefs(temp.db, { muted_rules: [], repeat_minutes: 30 }, nowIsoWithOffset(now()))
    await tick([])
    expect(send).not.toHaveBeenCalled()
    expect(listAllTelegramSends(temp.db)).toEqual([])
  })
})

describe('only Telegram', () => {
  it('a muted rule still raises the toast and opens the phone push', async () => {
    saveTelegramPrefs(temp.db, { muted_rules: ['R13a'], repeat_minutes: 30 }, nowIsoWithOffset(now()))
    const common = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-common-'))
    try {
      const toasts: string[] = []
      const deliver = createDelivery({ db: temp.db, files: createNotifyFiles(common), toast: (title) => void toasts.push(title), telegram: delivery, newId: () => testId('line') })
      deliver({ watched: { account, login: 96_938 }, fired: [fire()], now: now() })
      await settle()
      expect(toasts).toHaveLength(1)
      expect(listAllPushes(temp.db)).toHaveLength(1)
      expect(send).not.toHaveBeenCalled()
      expect(skips()).toEqual(['muted'])
    } finally {
      fs.rmSync(common, { recursive: true, force: true })
    }
  })
})

describe('his settings, through the routes', () => {
  const routes = () => telegramRoutes({
    db: temp.db, now, store: createTelegramStore(path.join(temp.dataRoot, 'secrets')), send, appLanguage: createAppLanguageStore(temp.dataRoot),
  })
  const put = (body: unknown) => routes().request('/prefs', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

  it('reads his defaults before a save — nothing muted, 30 minutes — and what he saved after', async () => {
    expect(await (await routes().request('/prefs')).json()).toEqual({ muted_rules: [], repeat_minutes: 30, updated_at: null })
    expect((await put({ muted_rules: ['R13a', 'R24'], repeat_minutes: 15 })).status).toBe(200)
    expect(await (await routes().request('/prefs')).json()).toEqual({ muted_rules: ['R13a', 'R24'], repeat_minutes: 15, updated_at: nowIsoWithOffset(now()) })
  })

  it('refuses a rule that is not one, a rule twice, and a window out of range — and keeps what was stored', async () => {
    expect((await put({ muted_rules: ['R99'], repeat_minutes: 30 })).status).toBe(400)
    expect((await put({ muted_rules: ['R1', 'R1'], repeat_minutes: 30 })).status).toBe(400)
    expect((await put({ muted_rules: [], repeat_minutes: 1441 })).status).toBe(400)
    expect((await put({ muted_rules: [], repeat_minutes: 2.5 })).status).toBe(400)
    expect(await (await routes().request('/prefs')).json()).toMatchObject({ updated_at: null })
  })
})
