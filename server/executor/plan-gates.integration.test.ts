import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { GateRow } from '../../shared/executor/send-gates.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import { deal, facts, NOON } from '../../shared/live-guard/test-facts.ts'
import type { PlanDraft } from '../../shared/schemas/plan-draft.ts'
import { executorRoutes } from '../http/executor-routes.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { savePropRules } from '../repository/guard-settings.ts'
import { DEFAULT_PROP_RULES } from '../../shared/schemas/guard-settings.ts'
import { makeAccount } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createExecFiles } from './exec-files.ts'
import { createExecutorTokenStore } from './token-store.ts'
import { NO_QUOTES } from '../terminal/quote-source.ts'
import { flatTerminal } from '../test-support/flat-terminal.ts'

/**
 * **`POST /api/executor/plan-gates` — the plan form's live rows** (PLAN-2 item 3, D-765): S1–S6 of an unsaved draft,
 * judged on the guard's last reading of the day, and nothing written. The live guard's fixture day: noon on 2026-10-12,
 * broker UTC+3; 1 % per trade (100.00); the draft risks 52.00 at 0.05 lot and 104.00 at 0.10.
 */
const LOGIN = 96_440
const NOW = new Date((NOON - 180 * 60) * 1000)

let temp: TempDb
let folder: string
let accountId: string
let judged: JudgedDay | null

beforeEach(() => {
  temp = makeTempDb()
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-plan-gates-'))
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: LOGIN, rr_min_hundredths: 200 })).id
  recordOffset(temp.db, { account_id: accountId, login: LOGIN, broker_day: '2026-10-11', offset_minutes: 180, measured_at: '2026-10-11T12:00:00+03:30' })
  const guard = facts()
  judged = { accountId, facts: guard, evaluation: evaluate(guard, []), deals: [deal({ entry: 'IN', commission_minor: -100, volume_lots_hundredths: 5, broker_time_unix: NOON - 2 * 86_400 })], dealsAtMs: NOW.getTime(), atMs: NOW.getTime() }
})
afterEach(() => {
  temp.cleanup()
  fs.rmSync(folder, { recursive: true, force: true })
})

const app = () => new Hono().route('/api/executor', executorRoutes({
  db: temp.db, files: createExecFiles({ folder, override: true }), token: createExecutorTokenStore(path.join(temp.dataRoot, 'secrets')),
  judgedOf: () => judged, now: () => NOW, randomBytes: () => new Uint8Array(8), quotes: NO_QUOTES, terminal: flatTerminal(LOGIN),
}))

const draft = (over: Partial<PlanDraft> = {}): PlanDraft => ({
  account_id: accountId, card_id: null, day: '2026-10-12', symbol: 'XAUUSD', direction: 'LONG',
  entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 417_000, volume_lots_hundredths: 5, setup_id: null, target2_price_scaled: null, part1_lots_hundredths: null, ...over,
})

async function ask(body: unknown): Promise<Response> {
  return app().request('/api/executor/plan-gates', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
}

async function rowsOf(body: PlanDraft): Promise<{ rows: GateRow[]; risk_minor: number | null }> {
  const response = await ask(body)
  expect(response.status).toBe(200)
  return (await response.json()) as { rows: GateRow[]; risk_minor: number | null }
}

describe('the plan form’s rows', () => {
  it('judges S1–S6 of the draft as typed, and never S7–S9', async () => {
    const ok = await rowsOf(draft())
    expect(ok.rows.map((row) => [row.gate, row.pass])).toEqual([['S1', true], ['S2', true], ['S3', true], ['S4', true], ['S5', true], ['S6', true]])
    expect(ok.risk_minor).toBe(5_200)
    const above = await rowsOf(draft({ volume_lots_hundredths: 10 }))
    expect(above.rows[2]).toEqual({ gate: 'S3', pass: false, reason: { key: 'risk-above', risk_minor: 10_400, cap_minor: 10_000 } })
  })

  it('judges a draft’s two halves (PLAN-PARTS-2): each on its own target and lots, and the total’s risk as before', async () => {
    const pair = await rowsOf(draft({ target_price_scaled: 416_000, target2_price_scaled: 418_000, volume_lots_hundredths: 5, part1_lots_hundredths: 3 }))
    expect(pair.rows[0]?.pass).toBe(true)
    expect(pair.rows[1]).toEqual({ gate: 'S2', pass: false, reason: { key: 'rr-parts-below', first_hundredths: 100, second_hundredths: 300, average_hundredths: 180, min_hundredths: 200, source: 'account' } })
    expect(pair.risk_minor).toBe(5_200)
    // Half-typed: a second target at the first, and a first half not yet there.
    expect((await rowsOf(draft({ target2_price_scaled: 417_000, part1_lots_hundredths: 3 }))).rows[0]?.reason).toEqual({ key: 'target2-side' })
    expect((await rowsOf(draft({ target2_price_scaled: 418_000 }))).rows[0]?.reason).toEqual({ key: 'half-empty', half: 1 })
  })

  it('an empty draft is ✖ incomplete, and a guard that has not judged leaves S3–S6 ✖', async () => {
    const empty = await rowsOf(draft({ target_price_scaled: null, volume_lots_hundredths: null }))
    expect(empty.rows[0]?.reason).toEqual({ key: 'incomplete', missing: ['target', 'lots'] })
    judged = null
    const unread = await rowsOf(draft())
    expect(unread.rows.filter((row) => !row.pass).map((row) => row.gate)).toEqual(['S3', 'S4', 'S5', 'S6'])
  })

  it('refuses a body that is not a draft, and answers 404 for an account that does not exist', async () => {
    expect((await ask({ ...draft(), entry_price_scaled: 4150.5 })).status).toBe(400)
    expect((await ask({ ...draft(), extra: 1 })).status).toBe(400)
    expect((await ask(draft({ account_id: '00000000-0000-4000-8000-000000000000' }))).status).toBe(404)
  })

  it('writes nothing, however often it is asked — no row, no request file', async () => {
    const everything = (): string => JSON.stringify(
      (temp.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[])
        .map(({ name }) => [name, temp.db.prepare(`SELECT * FROM ${name}`).all()]),
    )
    const before = everything()
    for (let asking = 0; asking < 5; asking += 1) await rowsOf(draft({ volume_lots_hundredths: 5 + asking }))
    expect(everything()).toBe(before)
    expect(fs.readdirSync(folder)).toEqual([])
  })

  /**
   * SURVIVE-1 §3 (D-781): the setup lock beside the rows, never one of them — S1–S6 are the same either way. Red-proof:
   * the account's list never read.
   */
  it('says when the draft’s setup is off the account’s list — by name, every version — and changes no row', async () => {
    const outside = async (setup_id: string | null) => ((await (await ask(draft({ setup_id }))).json()) as { setup_outside: boolean; rows: GateRow[] })
    expect((await outside('NONE')).setup_outside).toBe(false) // no list: nothing is outside
    savePropRules(temp.db, accountId, { ...DEFAULT_PROP_RULES, allowed_setups: ['BRK'] }, '2026-10-12T09:00:00+03:30')
    expect((await outside('NONE')).setup_outside).toBe(false) // «Main», the built-in play — never outside (HOUG-1, D-1026)
    expect((await outside(null)).setup_outside).toBe(false) // not tagged yet
    const off = await outside('SP2L@1.0')
    expect(off.setup_outside).toBe(true)
    expect(off.rows).toEqual((await outside('NONE')).rows)
  })
})
