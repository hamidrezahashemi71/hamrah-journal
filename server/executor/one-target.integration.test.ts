import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { formatHeartbeat } from '../../shared/executor/protocol.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { makeAccount, makeCard } from '../test-support/fixtures.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { createExecFiles } from './exec-files.ts'
import { createExecutorTokenStore } from './token-store.ts'

/**
 * **A one-target plan's answers are byte for byte what they were** (PLAN-PARTS-2, D-1237; the plan's §P7): the send dialog's read,
 * the form's rows and the request file, against `one-target.fixture.json` — written by this file's own code run on the commit
 * before the gates learned a second target. A changed byte here is a change to every plan he has.
 */
const FIXTURE = path.join(import.meta.dirname, 'one-target.fixture.json')
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)
const NUMBERS = { day: '2026-10-12', symbol: 'XAUUSD', direction: 'LONG', entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5 } as const
const PLAN = { kind: 'PLAN', ...NUMBERS } as const

let temp: TempDb
let folder: string
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-one-target-'))
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: 150 })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  saveExecRules(temp.db, accountId, { executor_enabled: 1, plan_lapse_minutes: 60 }, NOW.toISOString())
  createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')).write('h4mr4h-t0ken-0123456789')
  const beat = path.join(folder, `heartbeat-${String(LOGIN)}.txt`)
  fs.writeFileSync(beat, formatHeartbeat({ login: LOGIN, mode: 'DRY_RUN', enabled: true, trade_allowed: true, magic: 26_102_201, version: '1.01' }, '2026-10-12T12:00:00'))
  fs.utimesSync(beat, NOW, NOW)
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

/** Every answer as text, in one object: what the server says of plans that pass, fail and are not finished. */
async function answers(): Promise<Record<string, string>> {
  const guard = facts()
  const judged = { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })], dealsAtMs: NOW.getTime(), atMs: NOW.getTime() }
  const app = new Hono().route('/api/executor', executorRoutes({
    db: temp.db, files: createExecFiles({ folder, override: true }), token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')),
    judgedOf: () => judged, now: () => NOW, randomBytes: () => Uint8Array.from([1, 1, 2, 3, 4, 5, 6, 7]), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN),
  }))
  const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const plan = (more: Partial<Card> = {}): string => createCard(temp.db, makeCard(accountId, { ...PLAN, ...more }), BY_OWNER).id
  const read = async (more: Partial<Card> = {}): Promise<string> => (await app.request(`/api/executor/plans/${plan(more)}/preflight`)).text()
  const rows = async (more: object): Promise<string> => (await app.request('/api/executor/plan-gates', post({ account_id: accountId, card_id: null, setup_id: null, ...NUMBERS, ...more }))).text()
  const said: Record<string, string> = {
    passes: await read(),
    'rr below, risk above': await read({ target_price_scaled: 416_000, volume_lots_hundredths: 11 }),
    'a short': await read({ direction: 'SHORT', stop_price_scaled: 416_000, target_price_scaled: 413_000 }),
    'no target': await read({ target_price_scaled: null }),
    'the form, whole': await rows({}),
    'the form, unfinished': await rows({ target_price_scaled: null, volume_lots_hundredths: null }),
  }
  const id = plan()
  const sent = await app.request(`/api/executor/plans/${id}/send`, post({}))
  if (sent.status !== 201) throw new Error(await sent.text())
  const file = fs.readdirSync(folder).find((name) => name.startsWith('req-'))
  return { ...said, 'the request file': `${String(file)}\n${fs.readFileSync(path.join(folder, String(file)), 'utf8').replaceAll(id, '<plan>')}` }
}

it('the read, the form’s rows and the request file of a one-target plan are the fixture’s, byte for byte', async () => {
  expect(await answers()).toEqual(JSON.parse(fs.readFileSync(FIXTURE, 'utf8')))
})
