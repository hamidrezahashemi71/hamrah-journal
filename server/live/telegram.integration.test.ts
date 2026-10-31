import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { TelegramSettings } from '../../shared/schemas/telegram-settings.ts'
import { REVEAL_HEADER } from '../../shared/secret-reveal.ts'
import { exportJournal, takeBackup } from '../backup/export.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordAlert } from '../repository/alert-events.ts'
import { countTelegramTry, listAllTelegramSends, openTelegramSend } from '../repository/telegram-sends.ts'
import { INSTANT, makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { telegramRoutes } from '../http/telegram-routes.ts'
import { createAppLanguageStore, type AppLanguageStore } from './app-language.ts'
import { createTelegramDelivery, type TelegramDelivery } from './telegram-delivery.ts'
import { createTelegramSend, createTelegramStore, redact, telegramRequest, type SendOutcome, type TelegramStore } from './telegram.ts'
import { LRI, PDI } from './telegram-text.ts'

/**
 * **Telegram, the third transport** (5L-D part C, D-553): the request it makes, the one retry, the levels he chose —
 * and the token, which must reach the request's URL and nothing else: no log line, no row, no backup, no answer.
 */
const TOKEN = '123456789:AAHsecretSECRETsecretSECRETsecret_xyZ9'
const SETTINGS: TelegramSettings = { token: TOKEN, chat_id: '987654321', proxy_url: null, levels: [2, 3], language: 'en' }
const LOGIN = 96_938

let temp: TempDb
let store: TelegramStore
let accountId: string
let now: Date
const logged: string[] = []
const report = (cause: unknown): void => { logged.push(cause instanceof Error ? `${cause.message} ${String(cause.stack)}` : String(cause)) }
let answers: SendOutcome[]
const send = vi.fn<(settings: TelegramSettings, text: string) => Promise<SendOutcome>>(() => Promise.resolve(answers.shift() ?? { ok: true }))
let delivery: TelegramDelivery
let appLanguage: AppLanguageStore

const alert = (level: 1 | 2 | 3, rule: AlertEvent['rule'] = 'R24'): AlertEvent => {
  const event: AlertEvent = {
    id: testId('alert'), account_id: accountId, rule, level, subject: `PRICE:${testId('p')}`, step: 1, broker_day: '2026-10-14',
    broker_time: '2026-10-14T10:00:00', day: '2026-10-14', occurred_at: INSTANT,
    measured: { symbol: 'XAUUSD', price_scale: 100, level_scaled: 335_840, quote_scaled: 335_842, side: 'ask', direction: 'up' },
  }
  recordAlert(temp.db, event)
  return event
}
const settle = async (): Promise<void> => { await new Promise((resolve) => { setImmediate(resolve) }) }

beforeEach(() => {
  temp = makeTempDb()
  store = createTelegramStore(path.join(temp.dataRoot, 'secrets'), report)
  store.write(SETTINGS)
  accountId = createAccount(temp.db, makeAccount({ name: `FeneFX ${String(LOGIN)}`, mt5_account_number: LOGIN })).id
  now = new Date('2026-10-14T10:30:00+03:30')
  logged.length = 0
  answers = []
  send.mockClear()
  appLanguage = createAppLanguageStore(temp.dataRoot)
  delivery = createTelegramDelivery({ db: temp.db, store, send, appLanguage, now: () => now, report })
})
afterEach(() => { temp.cleanup() })

describe('the request', () => {
  it('posts the chat and the text to the bot’s sendMessage', () => {
    expect(telegramRequest(SETTINGS, 'Hamrah L2 - FeneFX')).toEqual({
      url: `https://api.telegram.org/bot${TOKEN}/sendMessage`,
      body: JSON.stringify({ chat_id: '987654321', text: 'Hamrah L2 - FeneFX', disable_web_page_preview: true }),
    })
  })

  it('says a failure with Telegram’s status and description, and the token masked if anything echoed it', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve({ ok: false, status: 401, json: () => Promise.resolve({ description: `Unauthorized ${TOKEN}` }) }))
    const outcome = await createTelegramSend(fetchImpl)(SETTINGS, 'x')
    expect(outcome).toEqual({ ok: false, error: 'Telegram answered 401: Unauthorized …xyZ9' })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, { method: string; body: string; redirect: string }]
    expect([url, init.method, init.redirect, JSON.parse(init.body)]).toEqual([`https://api.telegram.org/bot${TOKEN}/sendMessage`, 'POST', 'error', { chat_id: '987654321', text: 'x', disable_web_page_preview: true }])
  })

  it('says a network failure by its code, never by its message — which can carry the URL', async () => {
    const failure = new TypeError(`fetch failed for https://api.telegram.org/bot${TOKEN}/sendMessage`, { cause: { code: 'ECONNREFUSED' } })
    const outcome = await createTelegramSend(() => Promise.reject(failure))(SETTINGS, 'x')
    expect(outcome).toEqual({ ok: false, error: 'Telegram could not be reached (ECONNREFUSED)' })
  })

  it('masks every copy of the token', () => {
    expect(redact(`a ${TOKEN} b bot${TOKEN}`, TOKEN)).toBe('a …xyZ9 b bot…xyZ9')
  })
})

describe('the delivery, tick by tick', () => {
  it('sends the levels he chose, one message per account, with the account’s name and its login masked', async () => {
    delivery.deliver({ fired: [alert(1, 'R23'), alert(2), alert(3, 'R2')], now })
    await settle()
    expect(send).toHaveBeenCalledTimes(1)
    const text = send.mock.calls[0]?.[1] ?? ''
    expect(text.split('\n')[0]).toBe('Hamrah L3 - FeneFX 6938')
    // The day view's own English sentence (WRAP-2 item 1), the R-code before it.
    expect(text).toContain('R24 XAUUSD: the Ask reached 3358.42 — your price alert at 3358.40.')
    expect(text).not.toContain('R23')
    expect(listAllTelegramSends(temp.db).map((row) => row.state)).toEqual(['sent', 'sent'])
  })

  it('sends level 1 too once he chose it, and nothing at all when Telegram is not set', async () => {
    store.write({ ...SETTINGS, levels: [1] })
    delivery.deliver({ fired: [alert(1, 'R23'), alert(2)], now })
    await settle()
    expect(send.mock.calls[0]?.[1]).toContain('R23')
    expect(send.mock.calls[0]?.[1]).not.toContain('R24')

    store.remove()
    send.mockClear()
    delivery.deliver({ fired: [alert(2)], now })
    await settle()
    expect(send).not.toHaveBeenCalled()
  })

  it('retries a failed send once, ten seconds later — and never a third time', async () => {
    answers = [{ ok: false, error: 'Telegram could not be reached (ECONNREFUSED)' }, { ok: false, error: 'Telegram answered 502' }]
    delivery.deliver({ fired: [alert(2)], now })
    await settle()
    expect(listAllTelegramSends(temp.db)[0]).toMatchObject({ state: 'pending', attempts: 1 })

    now = new Date(now.getTime() + 5_000)
    delivery.deliver({ fired: [], now })
    await settle()
    expect(send).toHaveBeenCalledTimes(1) // not before its ten seconds

    now = new Date(now.getTime() + 5_000)
    delivery.deliver({ fired: [], now })
    await settle()
    expect(send).toHaveBeenCalledTimes(2)
    expect(listAllTelegramSends(temp.db)[0]).toMatchObject({ state: 'failed', attempts: 2, error: 'Telegram answered 502' })

    now = new Date(now.getTime() + 60_000)
    delivery.deliver({ fired: [], now })
    await settle()
    expect(send).toHaveBeenCalledTimes(2)
    expect(logged.some((line) => line.includes('[telegram] R24 not sent (try 2 of 2): Telegram answered 502'))).toBe(true)
  })

  it('a second try that never answered — the journal stopped while it was out — is failed when its time is up, never tried a third time', async () => {
    const one = alert(2)
    openTelegramSend(temp.db, one.id, '2026-10-14T10:00:00+03:30')
    countTelegramTry(temp.db, one.id, 1, '2026-10-14T10:00:10+03:30', '2026-10-14T10:00:00+03:30')
    countTelegramTry(temp.db, one.id, 2, '2026-10-14T10:00:20+03:30', '2026-10-14T10:00:10+03:30')
    delivery.deliver({ fired: [], now })
    await settle()
    expect(send).not.toHaveBeenCalled()
    expect(listAllTelegramSends(temp.db)[0]).toMatchObject({ state: 'failed', attempts: 2, error: 'no answer from the second try' })
  })

  it('sent on the retry is sent', async () => {
    answers = [{ ok: false, error: 'no answer from Telegram in time' }, { ok: true }]
    delivery.deliver({ fired: [alert(2)], now })
    await settle()
    now = new Date(now.getTime() + 10_000)
    delivery.deliver({ fired: [], now })
    await settle()
    expect(listAllTelegramSends(temp.db)[0]).toMatchObject({ state: 'sent', attempts: 2 })
  })

  it('never waits for Telegram: the delivery returns while the request is still out, and that try is not sent twice', async () => {
    let answer: (outcome: SendOutcome) => void = () => undefined
    send.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    delivery.deliver({ fired: [alert(2)], now })
    now = new Date(now.getTime() + 15_000)
    delivery.deliver({ fired: [], now }) // its retry time has come, and the first try has not answered
    expect(send).toHaveBeenCalledTimes(1)
    answer({ ok: true })
    await settle()
    expect(listAllTelegramSends(temp.db)[0]?.state).toBe('sent')
  })
})

describe('the token goes nowhere but the request', () => {
  it('is in no log line, no row, no backup and no answer of the routes', async () => {
    answers = [{ ok: false, error: redact(`Telegram answered 401: ${TOKEN}`, TOKEN) }, { ok: false, error: redact(TOKEN, TOKEN) }]
    delivery.deliver({ fired: [alert(2)], now })
    await settle()
    now = new Date(now.getTime() + 10_000)
    delivery.deliver({ fired: [], now })
    await settle()

    const routes = telegramRoutes({ db: temp.db, now: () => now, store, send, appLanguage })
    const answersOfRoutes = [
      await (await routes.request('/')).text(),
      await (await routes.request('/', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: '', chat_id: '987654321', proxy_url: '', levels: [2], language: 'en' }) })).text(),
      await (await routes.request('/test', { method: 'POST' })).text(),
    ]
    expect(JSON.parse(answersOfRoutes[0] ?? '{}')).toEqual({ configured: true, token_last4: 'xyZ9', chat_id: '987654321', proxy_url: null, levels: [2, 3], language: 'en' })

    const backup = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, now)
    const backupFiles = fs.readdirSync(backup.backup.directory, { recursive: true, encoding: 'utf8' })
      .map((name) => path.join(backup.backup.directory, name)).filter((file) => fs.statSync(file).isFile()).map((file) => fs.readFileSync(file, 'utf8'))
    const secretPart = TOKEN.split(':')[1] ?? ''
    for (const text of [...logged, JSON.stringify(exportJournal(temp.db, now)), JSON.stringify(listAllTelegramSends(temp.db)), ...backupFiles, ...answersOfRoutes]) {
      expect(text).not.toContain(secretPart)
    }
    // The empty token in the save kept the stored one.
    expect(store.read()?.token).toBe(TOKEN)
  })

  /** UX-7 item 1 (D-846): the one route that carries it — on his press, from his page, on his machine; never cached. */
  it('is read back by the one reveal route only, with its header, from this machine', async () => {
    const routes = telegramRoutes({ db: temp.db, now: () => now, store, send, appLanguage })
    const revealed = await routes.request('/token', { headers: { [REVEAL_HEADER]: '1' } })
    expect(revealed.status).toBe(200)
    expect(revealed.headers.get('cache-control')).toBe('no-store')
    expect(await revealed.json()).toEqual({ token: TOKEN })
    for (const refused of [await routes.request('/token'), await routes.request('/token', { headers: { [REVEAL_HEADER]: '1', host: 'journal.attacker.example' } })]) {
      expect(refused.status).toBe(403)
      expect(await refused.text()).not.toContain(TOKEN.split(':')[1] ?? '')
    }
  })

  it('is written to the secrets folder only, whole', () => {
    const file = path.join(temp.dataRoot, 'secrets', 'telegram.json')
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual(SETTINGS)
    expect(fs.readdirSync(path.dirname(file))).toEqual(['telegram.json'])
  })

  it('a damaged settings file is Telegram off, said once', () => {
    fs.writeFileSync(path.join(temp.dataRoot, 'secrets', 'telegram.json'), '{"token":')
    expect(store.read()).toBeNull()
    expect(store.read()).toBeNull()
    expect(logged.filter((line) => line.includes('[telegram]'))).toHaveLength(1)
  })
})

/** «زبان پیام‌ها» (WRAP-2 item 1, D-564): Farsi, English, or the app's language at send time — from the day view's own words. */
describe('the language he chose', () => {
  const FARSI_R24 = `R24 ${LRI}XAUUSD${PDI}: ${LRI}Ask${PDI} به ${LRI}3358.42${PDI} رسید — هشدار قیمت شما روی ${LRI}3358.40${PDI}.`
  const ENGLISH_R24 = 'R24 XAUUSD: the Ask reached 3358.42 — your price alert at 3358.40.'
  const lastText = (): string => send.mock.calls.at(-1)?.[1] ?? ''

  it('sends the day view’s Farsi sentence, its figures isolated left to right, the header and R-code unchanged', async () => {
    store.write({ ...SETTINGS, language: 'fa' })
    delivery.deliver({ fired: [alert(2)], now })
    await settle()
    expect(lastText()).toBe(`Hamrah L2 - FeneFX 6938
${FARSI_R24}`)
  })

  it('follows the app: Farsi before any page has said, then each language the page reports, and the report survives a restart', async () => {
    store.write({ ...SETTINGS, language: 'app' })
    delivery.deliver({ fired: [alert(2)], now })
    await settle()
    expect(lastText()).toContain(FARSI_R24)

    const routes = telegramRoutes({ db: temp.db, now: () => now, store, send, appLanguage })
    const report = async (language: string) => routes.request('/app-language', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ language }) })
    expect((await report('en')).status).toBe(200)
    delivery.deliver({ fired: [alert(2)], now })
    await settle()
    expect(lastText()).toContain(ENGLISH_R24)
    expect(createAppLanguageStore(temp.dataRoot).read()).toBe('en')

    await report('fa')
    delivery.deliver({ fired: [alert(2)], now })
    await settle()
    expect(lastText()).toContain(FARSI_R24)
    expect((await report('de')).status).toBe(400)
  })

  it('reads a settings file written before WRAP-2 as «زبان فعلی اپ»', () => {
    const older: Partial<TelegramSettings> = { ...SETTINGS }
    delete older.language
    fs.writeFileSync(path.join(temp.dataRoot, 'secrets', 'telegram.json'), JSON.stringify(older), 'utf8')
    expect(createTelegramStore(path.join(temp.dataRoot, 'secrets'), report).read()?.language).toBe('app')
  })

  it('sends «تست ارسال» in the language he chose', async () => {
    store.write({ ...SETTINGS, language: 'fa' })
    await telegramRoutes({ db: temp.db, now: () => now, store, send, appLanguage }).request('/test', { method: 'POST' })
    expect(lastText()).toBe('ژورنال همراه — پیام آزمایشی. هشدارهای سطح‌هایی که انتخاب کرده‌اید اینجا می‌رسند.')
  })
})
