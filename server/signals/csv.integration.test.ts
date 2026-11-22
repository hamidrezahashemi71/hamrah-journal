import fs from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { CsvAnswer } from '../../shared/schemas/stats.ts'
import type { Signal, SignalsRangeView } from '../../shared/schemas/signal.ts'
import { createAccount } from '../repository/accounts.ts'
import { addShadowOutcome } from '../repository/signal-shadow-outcomes.ts'
import { addSignal } from '../repository/signals.ts'
import { makeAccount, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { SHADOW_COLUMNS, SHADOW_CSV } from './csv.ts'
import { signalRoutes } from './routes.ts'

/**
 * **«آمار»'s range of shadow signals, and its one CSV** (SIG-HIST-1 item 4, D-1076): the same lines as the day's list over
 * broker days `[from, to]`; the CSV written whole into a folder of its own in the folder he picks, never inside the
 * journal's data folder, whole numbers in their stored units and an empty cell for nothing.
 */
let temp: TempDb
let accountId: string
let picked: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'His', mt5_account_number: 53_196_379 })).id
  picked = path.join(temp.dataRoot, '..', `picked-${crypto.randomUUID()}`)
})
afterEach(() => {
  fs.rmSync(picked, { recursive: true, force: true })
  temp.cleanup()
})

function signal(day: string, hhmm: string): Signal {
  const row: Signal = {
    id: testId('signal'), account_id: accountId, symbol: 'XAUUSD', signal_time: Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5))) / 1000,
    broker_day: day, side: 'SHORT', e1_scaled: 400_000, sl_scaled: 400_900, tp_scaled: 398_200, atr_scaled: 150, price_scale: 100,
    broker_offset_minutes: 120, context_in_force: 'RANGE', news_blocked: null, status: 'SHADOW', detected_at: '2026-11-18T13:32:05+03:30',
  }
  addSignal(temp.db, row)
  return row
}

const routes = (pick: string | null, dataRoot = temp.dataRoot) => signalRoutes({
  db: temp.db, readingOf: () => 'OK', now: () => new Date('2026-11-23T10:00:00Z'),
  csv: { pickFolder: () => Promise.resolve(pick), exportRoot: picked, dataRoot, newId: () => crypto.randomUUID() },
})
const post = (app: ReturnType<typeof routes>, from: string, to: string) =>
  app.request(`/accounts/${accountId}/csv`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from, to }) })

describe('the range', () => {
  it('every signal of the broker days asked for, each with its line; a reversed range is refused', async () => {
    const a = signal('2026-11-17', '10:40')
    const b = signal('2026-11-18', '12:05')
    signal('2026-11-20', '11:00') // outside
    const view = await (await routes(null).request(`/accounts/${accountId}/history?from=2026-11-17&to=2026-11-18`)).json() as SignalsRangeView
    expect([view.signals.map((one) => one.id), view.history.map((one) => one.signal_id), view.currency]).toEqual([[a.id, b.id], [a.id, b.id], 'USD'])
    expect((await routes(null).request(`/accounts/${accountId}/history?from=2026-11-18&to=2026-11-17`)).status).toBe(400)
  })
})

describe('the CSV', () => {
  it('one row per signal, the contract\'s columns, whole numbers in their units, an empty cell for nothing', async () => {
    const judged = signal('2026-11-17', '10:40')
    signal('2026-11-18', '12:05')
    addShadowOutcome(temp.db, {
      signal_id: judged.id, account_id: accountId, price_scale: 100, day_rule: 'CAPPED', bt_outcome: 'STOP', bt_fill_time: judged.signal_time + 120,
      bt_fill_scaled: 400_000, bt_exit_time: judged.signal_time + 300, bt_exit_scaled: 400_900, bt_leg2_time: null, lots_hundredths: 11,
      lots2_hundredths: 0, bt_net_minor: -10_623, bt_r_hundredths: -106, start_balance_minor: 1_000_000, computed_at: '2026-11-18T02:30:00+03:30',
    })
    const answer = await (await post(routes(picked), '2026-11-17', '2026-11-18')).json() as CsvAnswer
    if (!answer.ok) throw new Error('not written')
    expect(answer.rows).toEqual({ shadow_signals: 2 })
    expect(path.dirname(answer.folder)).toBe(path.resolve(picked))
    const lines = fs.readFileSync(path.join(answer.folder, SHADOW_CSV), 'utf8').split('\r\n')
    expect(lines[0]).toBe(SHADOW_COLUMNS.join(','))
    const cells = (lines[1] ?? '').split(',')
    const at = (column: (typeof SHADOW_COLUMNS)[number]): string | undefined => cells[SHADOW_COLUMNS.indexOf(column)]
    expect([at('broker_day'), at('broker_time'), at('side'), at('structure'), at('news'), at('e1_scaled'), at('outcome'), at('day_rule'), at('bt_net_minor'), at('bt_r_hundredths'), at('action'), at('real_state'), at('real_net_minor')])
      .toEqual(['2026-11-17', '10:40', 'SHORT', 'RANGE', '', '400000', 'STOP', 'CAPPED', '-10623', '-106', 'UNKNOWN', 'NONE', ''])
    expect((lines[2] ?? '').split(',')[SHADOW_COLUMNS.indexOf('outcome')]).toBe('NOT_JUDGED')
    expect(lines).toHaveLength(4) // header, two rows, the last line's \r\n
  })

  it('no folder picked writes nothing; a folder inside the journal\'s data folder is refused in a sentence', async () => {
    signal('2026-11-17', '10:40')
    expect(await (await post(routes(null), '2026-11-17', '2026-11-17')).json()).toEqual({ ok: false, picked: false })
    const inside = path.join(temp.dataRoot, 'exports')
    const answer = await (await post(routes(inside), '2026-11-17', '2026-11-17')).json() as CsvAnswer
    expect(answer).toMatchObject({ ok: false, picked: true })
    expect(fs.existsSync(inside)).toBe(false)
  })
})
