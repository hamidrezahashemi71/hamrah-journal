import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ReminderView } from '../../shared/schemas/reminder.ts'
import type { TelegramSettings } from '../../shared/schemas/telegram-settings.ts'
import type { WaitTask } from '../../shared/schemas/wait-task.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { createAppLanguageStore } from '../live/app-language.ts'
import { createTelegramStore, type SendOutcome } from '../live/telegram.ts'
import { createReminderPass, type ReminderPass } from '../reminders/pass.ts'
import { createAccount } from '../repository/accounts.ts'
import { listAllReminders, putBackReminder } from '../repository/reminders.ts'
import { countWaitTasksDone } from '../repository/wait-tasks.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **«فهرست انتظار» end to end against a real database** (WAIT-1, D-785…): his eight tasks in his order; «شروع» on the
 * top, one under way at a time; «رد» to the bottom; «تمام» counted for the day review by his day; a drag's order taken
 * whole or not at all; and «یادآوری در پایان» — a FIELD-1C reminder due when the minutes are up, rung by the same pass,
 * its Telegram line with no day link, ended by «تمام» or «رد» before it rings.
 */
const SETTINGS: TelegramSettings = { token: '123456789:AAHsecretSECRETsecretSECRETsecret_xyZ9', chat_id: '987654321', proxy_url: null, levels: [2, 3], language: 'fa' }

let temp: TempDb
let clock: number
let ids: number
let app: ReturnType<typeof createApp>
let pass: ReminderPass
const send = vi.fn<(settings: TelegramSettings, text: string) => Promise<SendOutcome>>(() => Promise.resolve({ ok: true }))
const now = (): Date => new Date(clock)
/** His wall clock on 2026-10-28 — the same in any zone the machine is in. */
const local = (hour: number, minute = 0): string => nowIsoWithOffset(new Date(2026, 9, 28, hour, minute))
const at = (iso: string): void => void (clock = Date.parse(iso))

beforeEach(() => {
  temp = makeTempDb()
  at(local(12, 0))
  ids = 0
  send.mockClear()
  const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now, newId })
  const store = createTelegramStore(path.join(temp.dataRoot, 'secrets'))
  store.write(SETTINGS)
  pass = createReminderPass({ db: temp.db, store, send, appLanguage: createAppLanguageStore(temp.dataRoot), origin: 'http://127.0.0.1:8787', now })
})
afterEach(() => { temp.cleanup() })

const request = async (method: string, url: string, body?: unknown): Promise<Response> =>
  app.request(url, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const list = async (response: Promise<Response> | Response): Promise<WaitTask[]> => ((await (await response).json()) as { tasks: WaitTask[] }).tasks
const titles = (tasks: readonly WaitTask[]): string[] => tasks.map((task) => task.title)
const reminders = async (): Promise<ReminderView[]> => ((await (await request('GET', '/api/reminders')).json()) as { reminders: ReminderView[] }).reminders
const tick = async (): Promise<void> => { pass.tick(now()); await new Promise((resolve) => { setImmediate(resolve) }) }

describe('the list', () => {
  it('starts with his eight, in his order, all to do', async () => {
    const tasks = await list(request('GET', '/api/wait-tasks'))
    expect(titles(tasks)).toEqual([
      'مرور یک درس از کتابخانه', 'پنج دقیقه تنفس / کشش', 'یک بخش از SP2L v2 را بازنویسی کن', 'یک ویدیوی Hougaard/Steenbarger',
      'کارت‌های دیروز را دوباره بخوان، نه چارت', 'آب، غذا، پنجره', 'یک آیتم صف را بازخوانی کن', 'پیاده‌روی کوتاه',
    ])
    expect(new Set(tasks.map((task) => task.status))).toEqual(new Set(['TODO']))
  })

  it('adds at the bottom, edits in place, and deletes', async () => {
    const added = await list(request('POST', '/api/wait-tasks', { title: 'چای', note: '', kind: 'LIFE', minutes: 5 }))
    expect(added.at(-1)).toMatchObject({ title: 'چای', kind: 'LIFE', minutes: 5, status: 'TODO', account_id: null })
    const id = added.at(-1)?.id ?? ''
    expect((await list(request('PUT', `/api/wait-tasks/${id}`, { title: 'چای سبز', note: 'بدون شکر', kind: 'LIFE', minutes: 10 }))).at(-1))
      .toMatchObject({ title: 'چای سبز', note: 'بدون شکر', minutes: 10 })
    expect(await list(request('DELETE', `/api/wait-tasks/${id}`))).toHaveLength(8)
    expect((await request('DELETE', `/api/wait-tasks/${id}`)).status).toBe(404)
  })

  it('refuses a blank title, minutes outside 5 … 30, and an unknown kind before anything is written', async () => {
    for (const body of [{ title: '  ', note: '', kind: 'LIFE', minutes: 5 }, { title: 'x', note: '', kind: 'LIFE', minutes: 31 }, { title: 'x', note: '', kind: 'WORK', minutes: 5 }]) {
      expect((await request('POST', '/api/wait-tasks', body)).status).toBe(400)
    }
    expect(await list(request('GET', '/api/wait-tasks'))).toHaveLength(8)
  })

  it('takes a drag’s order whole — and refuses one drawn from a list that has changed since', async () => {
    const tasks = await list(request('GET', '/api/wait-tasks'))
    const reversed = tasks.map((task) => task.id).reverse()
    expect(titles(await list(request('PUT', '/api/wait-tasks/order', { ids: reversed })))).toEqual(titles(tasks).reverse())
    expect((await request('PUT', '/api/wait-tasks/order', { ids: reversed.slice(1) })).status).toBe(409)
    expect(titles(await list(request('GET', '/api/wait-tasks')))).toEqual(titles(tasks).reverse())
  })
})

describe('«شروع», «تمام», «رد»', () => {
  const first = async (): Promise<WaitTask> => (await list(request('GET', '/api/wait-tasks')))[0] as WaitTask

  it('starts the top task now, lets one be under way at a time, and counts it done on his day', async () => {
    const top = await first()
    const started = await list(request('POST', `/api/wait-tasks/${top.id}/start`, { remind: false }))
    expect(started[0]).toMatchObject({ id: top.id, status: 'DOING', started_at: local(12, 0) })
    const second = started[1] as WaitTask
    expect((await request('POST', `/api/wait-tasks/${second.id}/start`, { remind: false })).status).toBe(409)
    at(local(12, 9))
    const done = await list(request('POST', `/api/wait-tasks/${top.id}/done`))
    expect(done.map((task) => task.id)).not.toContain(top.id)
    const accountId = createAccount(temp.db, makeAccount()).id
    expect(countWaitTasksDone(temp.db, accountId, '2026-10-28')).toEqual({ done_n: 1, minutes: 10 })
    expect(countWaitTasksDone(temp.db, accountId, '2026-10-27')).toEqual({ done_n: 0, minutes: 0 })
  })

  it('skips to the bottom — a task under way too, its minutes ended — and a skipped task starts again', async () => {
    const top = await first()
    await request('POST', `/api/wait-tasks/${top.id}/start`, { remind: false })
    const skipped = await list(request('POST', `/api/wait-tasks/${top.id}/skip`))
    expect(skipped.at(-1)).toMatchObject({ id: top.id, status: 'SKIPPED', started_at: null })
    expect((await list(request('POST', `/api/wait-tasks/${top.id}/start`, { remind: false }))).find((task) => task.id === top.id))
      .toMatchObject({ status: 'DOING' })
  })
})

describe('«یادآوری در پایان»', () => {
  it('rings when the minutes are up, through the reminders’ pass, with his task as its line and no day link', async () => {
    const top = await list(request('GET', '/api/wait-tasks')).then((tasks) => tasks[0] as WaitTask)
    await request('POST', `/api/wait-tasks/${top.id}/start`, { remind: true })
    const [set] = await reminders()
    expect(set).toMatchObject({ account_id: null, day: null, first_line: top.title, reminder: { wait_task_id: top.id, card_id: null, due_at: local(12, 10), status: 'pending' } })

    at(local(12, 9))
    await tick()
    expect((await reminders())[0]?.reminder.status).toBe('pending')
    at(local(12, 10))
    await tick()
    expect((await reminders())[0]?.reminder).toMatchObject({ status: 'fired', fired_at: local(12, 10), telegram_state: 'sent' })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]?.[1]).toBe(`🔔 یادآوری · ${top.title}`)

    await request('POST', `/api/wait-tasks/${top.id}/done`)
    expect(await reminders()).toEqual([])
  })

  it('never rings for a task finished, skipped or deleted before its minutes are up', async () => {
    const tasks = await list(request('GET', '/api/wait-tasks'))
    for (const [index, end] of [[0, 'done'], [1, 'skip'], [2, 'delete']] as const) {
      const task = tasks[index] as WaitTask
      await request('POST', `/api/wait-tasks/${task.id}/start`, { remind: true })
      if (end === 'delete') await request('DELETE', `/api/wait-tasks/${task.id}`)
      else await request('POST', `/api/wait-tasks/${task.id}/${end}`)
    }
    at(local(13, 0))
    await tick()
    expect(send).not.toHaveBeenCalled()
    expect(await reminders()).toEqual([])
  })

  /** `data-integrity-reviewer`, WAIT-1: the countdown and the ring never disagree, and a task finished never rings. */
  it('moves the ring with the minutes when a task under way is edited', async () => {
    const top = await list(request('GET', '/api/wait-tasks')).then((tasks) => tasks[0] as WaitTask)
    await request('POST', `/api/wait-tasks/${top.id}/start`, { remind: true })
    await request('PUT', `/api/wait-tasks/${top.id}`, { title: top.title, note: '', kind: top.kind, minutes: 20 })
    expect((await reminders())[0]?.reminder.due_at).toBe(local(12, 20))
  })

  it('sends no Telegram retry for a task finished after its first try failed', async () => {
    const top = await list(request('GET', '/api/wait-tasks')).then((tasks) => tasks[0] as WaitTask)
    send.mockImplementationOnce(() => Promise.resolve({ ok: false, error: 'offline' }))
    await request('POST', `/api/wait-tasks/${top.id}/start`, { remind: true })
    at(local(12, 10))
    await tick()
    expect(send).toHaveBeenCalledTimes(1)
    await request('POST', `/api/wait-tasks/${top.id}/done`)
    at(local(12, 11))
    await tick()
    expect(send).toHaveBeenCalledTimes(1)
    expect(listAllReminders(temp.db)[0]).toMatchObject({ status: 'done', telegram_state: 'failed', telegram_next_at: null })
  })

  it('starts a task that a restored file left with an open reminder — ended, not a second one', async () => {
    const top = await list(request('GET', '/api/wait-tasks')).then((tasks) => tasks[0] as WaitTask)
    putBackReminder(temp.db, {
      id: '00000000-0000-4000-8000-0000000000f1', card_id: null, wait_task_id: top.id, due_at: local(9, 0), repeat: 'none', channel_browser: true,
      channel_telegram: false, status: 'pending', snoozed_until: null, fired_at: null, late: false, telegram_state: null, telegram_attempts: 0,
      telegram_next_at: null, created_at: local(9, 0), updated_at: local(9, 0),
    })
    expect((await request('POST', `/api/wait-tasks/${top.id}/start`, { remind: true })).status).toBe(200)
    expect(listAllReminders(temp.db).map((one) => one.status).sort()).toEqual(['done', 'pending'])
  })

  it('states every reminder its delete takes, done ones too (rule 6)', async () => {
    const top = await list(request('GET', '/api/wait-tasks')).then((tasks) => tasks[0] as WaitTask)
    await request('POST', `/api/wait-tasks/${top.id}/start`, { remind: true })
    await request('POST', `/api/wait-tasks/${top.id}/skip`)
    await request('POST', `/api/wait-tasks/${top.id}/start`, { remind: true })
    expect(await (await request('GET', `/api/wait-tasks/${top.id}/delete-counts`)).json()).toEqual({ reminders: 2 })
  })
})
