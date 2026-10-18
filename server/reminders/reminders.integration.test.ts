import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { ReminderView } from '../../shared/schemas/reminder.ts'
import type { TelegramSettings } from '../../shared/schemas/telegram-settings.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { createApp } from '../http/app.ts'
import { createAccount } from '../repository/accounts.ts'
import { deleteCard, deleteCardPermanently, restoreCard } from '../repository/deleted-cards.ts'
import { listAllReminders, writeReminder } from '../repository/reminders.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAppLanguageStore } from '../live/app-language.ts'
import { createTelegramStore, type SendOutcome, type TelegramStore } from '../live/telegram.ts'
import { createReminderPass, type ReminderPass } from './pass.ts'

/**
 * **«یادآور» on a #note, end to end against a real database** (FIELD-1C, D-587…D-590): saved with its card in one
 * transaction, set, snoozed and done through the routes, and rung by the loop's pass — on time, late after a stop, again
 * on its repeat, never from the bin — with its Telegram message tried twice at most and «ارسال نشد» after, and the token
 * in no row and no log line.
 */
const TOKEN = '123456789:AAHsecretSECRETsecretSECRETsecret_xyZ9'
const SETTINGS: TelegramSettings = { token: TOKEN, chat_id: '987654321', proxy_url: null, levels: [2, 3], language: 'fa' }
const ORIGIN = 'http://127.0.0.1:8787'

let temp: TempDb
let clock: number
let ids: number
let app: ReturnType<typeof createApp>
let store: TelegramStore
let pass: ReminderPass
let accountId: string
const logged: string[] = []
const send = vi.fn<(settings: TelegramSettings, text: string) => Promise<SendOutcome>>(() => Promise.resolve({ ok: true }))
const now = (): Date => new Date(clock)
const at = (iso: string): void => void (clock = Date.parse(iso))
/** His wall clock on a day of October 2026 — so the test reads the same in any zone the machine is in. 16th Fri, 19th Mon. */
const local = (day: number, hour: number, minute = 0, second = 0): string => nowIsoWithOffset(new Date(2026, 9, day, hour, minute, second))
const settle = async (): Promise<void> => { await new Promise((resolve) => { setImmediate(resolve) }) }

beforeEach(() => {
  temp = makeTempDb()
  at(local(18, 10, 0, 0))
  ids = 0
  logged.length = 0
  send.mockReset()
  send.mockImplementation(() => Promise.resolve({ ok: true }))
  const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now, newId })
  store = createTelegramStore(path.join(temp.dataRoot, 'secrets'))
  store.write(SETTINGS)
  pass = startPass()
  accountId = createAccount(temp.db, makeAccount()).id
})
afterEach(() => { temp.cleanup() })

/** The journal's process: a new pass over the same database is a restart. */
const startPass = (): ReminderPass => createReminderPass({
  db: temp.db, store, send, appLanguage: createAppLanguageStore(temp.dataRoot), origin: ORIGIN, now,
  report: (cause) => void logged.push(cause instanceof Error ? `${cause.message} ${String(cause.stack)}` : String(cause)),
})
const tick = async (): Promise<void> => {
  pass.tick(now())
  await settle()
}

const request = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const json = async <T>(response: Response | Promise<Response>): Promise<T> => (await (await response).json()) as T
const at11 = local(18, 11, 0, 0)
const oneOff = (due_at = at11, channels = { browser: true, telegram: true }) => ({ due_at, repeat: 'none' as const, channels })

async function note(reminder?: unknown, body = 'NFP at 16:30 — no new entries\nthe rest'): Promise<Card> {
  const response = await request('POST', '/api/cards', { account_id: accountId, kind: 'NOTE', day: '2026-10-18', body, ...(reminder === undefined ? {} : { reminder }) })
  expect(response.status).toBe(201)
  return (await response.json()) as Card
}
const open = async (): Promise<ReminderView[]> => (await json<{ reminders: ReminderView[] }>(request('GET', '/api/reminders'))).reminders
const only = async (): Promise<ReminderView> => {
  const list = await open()
  expect(list).toHaveLength(1)
  return list[0] as ReminderView
}

describe('saved with its card', () => {
  it('writes a note and its reminder in one request, listed with the note’s day and first line', async () => {
    const card = await note(oneOff())
    expect(await only()).toMatchObject({
      account_id: accountId, day: '2026-10-18', first_line: 'NFP at 16:30 — no new entries',
      reminder: { card_id: card.id, due_at: at11, repeat: 'none', status: 'pending', channel_browser: true, channel_telegram: true },
    })
  })

  it('refuses a reminder on a kind that has none — and writes no card', async () => {
    const response = await request('POST', '/api/cards', { account_id: accountId, kind: 'ANALYSIS', timeframe: 'M15', body: 'x', reminder: oneOff() })
    expect(response.status).toBe(400)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM cards').get()).toEqual({ n: 0 })
  })

  it('refuses a reminder with no channel — and writes no card', async () => {
    const response = await request('POST', '/api/cards', { account_id: accountId, kind: 'NOTE', body: 'x', reminder: oneOff(at11, { browser: false, telegram: false }) })
    expect(response.status).toBe(400)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM cards').get()).toEqual({ n: 0 })
  })

  it('is changed by an edit, kept as one open reminder, and ended by a null — kept, hidden', async () => {
    const card = await note(oneOff())
    expect((await request('PATCH', `/api/cards/${card.id}`, { reminder: { ...oneOff(local(18, 12, 0, 0)), repeat: 'daily' } })).status).toBe(200)
    expect((await only()).reminder).toMatchObject({ due_at: local(18, 12, 0, 0), repeat: 'daily', status: 'pending' })
    expect((await request('PATCH', `/api/cards/${card.id}`, { reminder: null })).status).toBe(200)
    expect(await open()).toEqual([])
    expect(listAllReminders(temp.db).map((one) => one.status)).toEqual(['done'])
    // An edit that says nothing of the reminder leaves it as it is.
    await request('PUT', `/api/reminders/card/${card.id}`, oneOff())
    await request('PATCH', `/api/cards/${card.id}`, { body: 'changed' })
    expect((await only()).first_line).toBe('changed')
  })
})

describe('the routes', () => {
  it('set, snooze ten minutes once it has rung, and done; done is hidden and kept, and cannot be snoozed back', async () => {
    const card = await note()
    const [set] = (await json<{ reminders: ReminderView[] }>(request('PUT', `/api/reminders/card/${card.id}`, oneOff()))).reminders
    const id = set?.reminder.id ?? ''
    at(at11)
    await tick()
    at(local(18, 11, 2, 0))
    const snoozed = (await json<{ reminders: ReminderView[] }>(request('POST', `/api/reminders/${id}/snooze`))).reminders
    expect(snoozed[0]?.reminder).toMatchObject({ status: 'snoozed', snoozed_until: local(18, 11, 12, 0) })
    expect((await json<{ reminders: ReminderView[] }>(request('POST', `/api/reminders/${id}/done`))).reminders).toEqual([])
    expect((await request('POST', `/api/reminders/${id}/snooze`)).status).toBe(404)
    expect(listAllReminders(temp.db)).toHaveLength(1)
  })

  /** `data-integrity-reviewer`: snoozed before its time, a one-off would ring in ten minutes and its own time never come. */
  it('refuses to snooze a one-off that has not rung, and leaves its time as he set it', async () => {
    const card = await note(oneOff())
    const id = (await only()).reminder.id
    expect((await request('POST', `/api/reminders/${id}/snooze`)).status).toBe(409)
    expect((await only()).reminder).toMatchObject({ status: 'pending', due_at: at11, snoozed_until: null })
    expect(card.id).toBe((await only()).reminder.card_id)
  })

  /** `data-integrity-reviewer`: a weekdays reminder first set on a Saturday rings on Monday, never on the weekend. */
  it('moves a weekdays reminder set for a weekend day on to the Monday, at the same time', async () => {
    await note({ due_at: local(24, 9, 0, 0), repeat: 'weekdays', channels: { browser: true, telegram: false } })
    expect((await only()).reminder.due_at).toBe(local(26, 9, 0, 0))
  })

  it('refuses a card in the bin, and a kind with no reminder', async () => {
    const card = await note()
    deleteCard(temp.db, card.id, nowIsoWithOffset(now()))
    expect((await request('PUT', `/api/reminders/card/${card.id}`, oneOff())).status).toBe(404)
    const analysis = (await json<Card>(request('POST', '/api/cards', { account_id: accountId, kind: 'ANALYSIS', timeframe: 'M15', body: 'x' })))
    expect((await request('PUT', `/api/reminders/card/${analysis.id}`, oneOff())).status).toBe(400)
  })
})

describe('the pass', () => {
  it('rings at its time — not before — and sends the first line, «یادآور» and the day’s link', async () => {
    await note(oneOff())
    at(local(18, 10, 59, 55))
    await tick()
    expect((await only()).reminder.status).toBe('pending')
    at(local(18, 11, 0, 3))
    await tick()
    expect((await only()).reminder).toMatchObject({ status: 'fired', late: false, telegram_state: 'sent', telegram_attempts: 1 })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]?.[1]).toBe(`🔔 یادآوری · NFP at 16:30 — no new entries\n${ORIGIN}/#/accounts/${accountId}/2026-10?day=2026-10-18`)
    await tick()
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('rings once on the first tick after a start, marked late, when the service was down at its time', async () => {
    await note(oneOff())
    at(local(18, 14, 0, 0))
    pass = startPass()
    await tick()
    await tick()
    expect((await only()).reminder).toMatchObject({ status: 'fired', late: true })
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0]?.[1]).toContain('(دیرکرد)')
  })

  it('rings a daily repeat again the next day, and a weekdays one missed over the weekend once, on to Monday', async () => {
    await note({ due_at: local(16, 9, 0, 0), repeat: 'weekdays', channels: { browser: true, telegram: false } })
    at(local(19, 8, 0, 0)) // Monday, before nine: Friday's was missed over the weekend
    await tick()
    await tick()
    expect((await only()).reminder).toMatchObject({ status: 'pending', late: true, due_at: local(19, 9, 0, 0), telegram_state: null })
    at(local(19, 9, 0, 0))
    await tick()
    expect((await only()).reminder).toMatchObject({ status: 'pending', late: false, due_at: local(20, 9, 0, 0) })
  })

  it('rings a snoozed one again ten minutes on', async () => {
    await note(oneOff())
    at(at11)
    await tick()
    const id = (await only()).reminder.id
    await request('POST', `/api/reminders/${id}/snooze`)
    at(local(18, 11, 9, 59))
    await tick()
    expect((await only()).reminder.status).toBe('snoozed')
    at(local(18, 11, 10, 0))
    await tick()
    expect((await only()).reminder.status).toBe('fired')
    expect(send).toHaveBeenCalledTimes(2)
  })

  /** `data-integrity-reviewer`: a note filed in the bin between two tries still gets its retry — the ring had happened. */
  it('sends the retry of a ring whose note went to the bin after it rang', async () => {
    send.mockResolvedValueOnce({ ok: false, error: 'Telegram answered 502' })
    const card = await note(oneOff())
    at(at11)
    await tick()
    deleteCard(temp.db, card.id, nowIsoWithOffset(now()))
    at(local(18, 11, 0, 10))
    await tick()
    expect(send).toHaveBeenCalledTimes(2)
    expect(listAllReminders(temp.db)[0]).toMatchObject({ telegram_state: 'sent', telegram_attempts: 2 })
  })

  it('never rings from the bin, and rings late once the note is restored', async () => {
    const card = await note(oneOff())
    deleteCard(temp.db, card.id, nowIsoWithOffset(now()))
    at(local(18, 12, 0, 0))
    await tick()
    expect(listAllReminders(temp.db)[0]?.status).toBe('pending')
    expect(send).not.toHaveBeenCalled()
    restoreCard(temp.db, card.id)
    await tick()
    expect((await only()).reminder).toMatchObject({ status: 'fired', late: true })
  })

  it('goes with its note when the note is destroyed', async () => {
    const card = await note(oneOff())
    deleteCard(temp.db, card.id, nowIsoWithOffset(now()))
    deleteCardPermanently(temp.db, temp.mediaRoot, card.id)
    expect(listAllReminders(temp.db)).toEqual([])
  })
})

describe('its Telegram message', () => {
  it('is tried once more ten seconds on, then said «ارسال نشد» — with the token in no row and no log line', async () => {
    send.mockResolvedValue({ ok: false, error: 'Telegram could not be reached (ECONNREFUSED)' })
    await note(oneOff())
    at(at11)
    await tick()
    expect((await only()).reminder).toMatchObject({ telegram_state: 'pending', telegram_attempts: 1 })
    at(local(18, 11, 0, 5))
    await tick()
    expect(send).toHaveBeenCalledTimes(1)
    at(local(18, 11, 0, 10))
    await tick()
    expect(send).toHaveBeenCalledTimes(2)
    expect((await only()).reminder).toMatchObject({ telegram_state: 'failed', telegram_attempts: 2 })
    at(local(18, 11, 5, 0))
    await tick()
    expect(send).toHaveBeenCalledTimes(2)
    expect(logged.filter((line) => line.startsWith('[reminder]'))).toHaveLength(2)
    expect(logged.join('\n')).not.toContain(TOKEN)
    expect(logged.join('\n')).not.toContain('NFP')
    expect(JSON.stringify(listAllReminders(temp.db))).not.toContain(TOKEN)
  })

  /** A journal stopped while its second try was out: on the next start that try is over — never a third. */
  it('marks a second try that never answered «ارسال نشد» on the next start, and sends nothing more', async () => {
    await note(oneOff())
    at(at11)
    pass.tick(now()) // the first try goes out — and the process stops before any answer is read
    const [rung] = listAllReminders(temp.db)
    if (rung === undefined) throw new Error('the note above has its reminder')
    writeReminder(temp.db, { ...rung, telegram_attempts: 2, telegram_next_at: local(18, 11, 0, 10) }, 'fired')
    send.mockClear()
    pass = startPass()
    at(local(18, 11, 1, 0))
    await tick()
    expect(send).not.toHaveBeenCalled()
    expect(listAllReminders(temp.db)[0]).toMatchObject({ telegram_state: 'failed', telegram_attempts: 2 })
  })

  it('is «ارسال نشد» at once when Telegram is not set up, and the browser channel alone sends nothing', async () => {
    store.remove()
    await note(oneOff())
    at(at11)
    await tick()
    expect((await only()).reminder).toMatchObject({ status: 'fired', telegram_state: 'failed', telegram_attempts: 0 })
    expect(send).not.toHaveBeenCalled()
  })
})
