import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AiStreamEvent } from '../../shared/ai/wire.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import { DEFAULT_GUARD_SETTINGS } from '../../shared/schemas/guard-settings.ts'
import { exportAnalytics } from '../analytics/export.ts'
import { exportJournal, takeBackup } from '../backup/export.ts'
import { exportDays } from '../http/day-export.ts'
import { AI_PATH, aiRoutes } from '../http/ai-routes.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard } from '../repository/cards.ts'
import { saveGuardSettings } from '../repository/guard-settings.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import type { AiClient } from './client.ts'
import { createAiKeyStore } from './key-store.ts'

/**
 * **The key goes nowhere but the call** (AI-1A, owner's input of 2026-10-28, D-795): after a whole day's use — a
 * question asked, an answer saved as a card — the key is in no route answer, no row of any table, no backup file on
 * disk, no day package, no analytics export and no log line; and `secrets/` holds it and nothing else of «گفت‌وگو».
 *
 * Red-proof, against this file alone: the key-status route made to answer the stored key whole — the case went red.
 */
const KEY = 'sk-ant-api03-LEAKSENTINEL9q8w7e6r5t4y3u2i1o0p'
const SECRET_PART = KEY.slice(7, 30)
const DAY = '2026-10-28'
const NOW = new Date(2026, 9, 28, 8, 0)

let temp: TempDb
let outside: string
let logged: string[]
beforeEach(() => {
  temp = makeTempDb()
  outside = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-ai-leak-'))
  logged = []
  for (const method of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, method).mockImplementation((...args: unknown[]) => { logged.push(args.map(String).join(' ')) })
})
afterEach(() => {
  vi.restoreAllMocks()
  temp.cleanup()
  fs.rmSync(outside, { recursive: true, force: true })
})

const filesUnder = (root: string): string[] =>
  fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).map((name) => path.join(root, name)).filter((file) => fs.statSync(file).isFile()).map((file) => fs.readFileSync(file, 'latin1'))

function everyRow(): string {
  const tables = temp.db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all() as { name: string }[]
  return JSON.stringify(tables.map(({ name }) => temp.db.prepare(`SELECT * FROM "${name}"`).all()))
}

describe('the AI key', () => {
  // A whole-tree scan gets a whole-tree timeout — `no-absence-as-zero.test.ts` says why, with the measurement (PLAN-1).
  it('is in no answer, no row, no backup, no export and no log — only in secrets/anthropic.json', async () => {
    let ids = 0
    const newId = (): string => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`
    const account = createAccount(temp.db, makeAccount({ mt5_account_number: null }))
    saveGuardSettings(temp.db, account.id, { ...DEFAULT_GUARD_SETTINGS, allowed_from_minute: 570, allowed_to_minute: 1_020 }, `${DAY}T07:00:00+03:30`)
    createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.NOTE, { day: DAY, occurred_at: `${DAY}T07:30:00+03:30`, body: 'یادداشت صبح' }), 'as-recorded')
    const secrets = path.join(temp.dataRoot, 'secrets')
    const sent: string[] = []
    const client: AiClient = {
      countTokens: (_key, request) => { sent.push(JSON.stringify(request)); return Promise.resolve({ ok: true, tokens: 900 }) },
      stream: (_key, request, onText) => { sent.push(JSON.stringify(request)); onText('پاسخ'); return Promise.resolve({ ok: true, text: 'پاسخ', inputTokens: 900, outputTokens: 50 }) },
    }
    const status = (): GuardStatus => ({ state: 'watching', account_id: account.id, login: 1, at: `${DAY}T08:00:00+03:30`, broker_day: DAY, unavailable: [], unpriced: [], scale_differs: [], no_recorder: [], budget: null, sizing: null, prop: null, trades: null, open_positions: 0, recorded_at: null, moves_at: null, day_pnl_minor: null, balance_at_day_start_minor: null, reader: 'never', calendar: 'none', price_unjudged: [], weights: { news_active: null, drawdown_active: null } })
    const app = new Hono()
    app.route(AI_PATH, aiRoutes({ db: temp.db, now: () => NOW, newId, keys: createAiKeyStore(secrets), client, status, sim: false }))
    const json = { 'content-type': 'application/json' }

    const answers = [await (await app.request(`${AI_PATH}/key`, { method: 'PUT', headers: json, body: JSON.stringify({ key: KEY, expires_on: '2026-11-27' }) })).text()]
    answers.push(await (await app.request(`${AI_PATH}/key`)).text())
    answers.push(await (await app.request(`${AI_PATH}/accounts/${account.id}/today`)).text())
    const streamed = await (await app.request(`${AI_PATH}/accounts/${account.id}/messages`, { method: 'POST', headers: json, body: JSON.stringify({ text: 'امروز؟', images: [] }) })).text()
    answers.push(streamed)
    const done = streamed.split('\n').filter((line) => line.startsWith('data: ')).map((line) => JSON.parse(line.slice(6)) as AiStreamEvent).at(-1)
    if (done?.type !== 'done') throw new Error(`answered: ${streamed}`)
    answers.push(await (await app.request(`${AI_PATH}/messages/${done.message.id}/save-analysis`, { method: 'POST' })).text())

    const backup = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, NOW)
    const days = exportDays({ db: temp.db, mediaRoot: temp.mediaRoot, exportRoot: path.join(outside, 'days'), newId, today: () => DAY }, account, DAY, DAY)
    expect(days).toMatchObject({ ok: true, written: [expect.any(String)] })
    exportAnalytics({ db: temp.db, exportRoot: path.join(outside, 'analytics'), accountId: null, from: null, to: null, today: DAY, tempName: newId(), protectedRoot: temp.dataRoot })

    const everywhere = [
      ...answers, ...sent, ...logged, everyRow(), JSON.stringify(exportJournal(temp.db, NOW)),
      ...filesUnder(backup.backup.directory), ...filesUnder(path.join(outside, 'days')), ...filesUnder(path.join(outside, 'analytics')),
    ]
    expect(everywhere.length).toBeGreaterThan(10)
    for (const text of everywhere) expect(text).not.toContain(SECRET_PART)

    expect(fs.readdirSync(secrets)).toEqual(['anthropic.json'])
    expect(fs.readFileSync(path.join(secrets, 'anthropic.json'), 'utf8')).toContain(KEY)
  }, 60_000)
})
