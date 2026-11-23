import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { PrepRunRowSchema } from '../../shared/schemas/prep.ts'
import { localDay } from '../../shared/time.ts'
import { exportJournal } from '../backup/export.ts'
import { createAccount, setAccountArchived } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { addPrepRun } from '../repository/prep.ts'
import { INSTANT, makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { PREP_PATH, prepRoutes } from './prep-routes.ts'
import { ROUTINE_PATH, routineRoutes } from './routine-routes.ts'

/**
 * **«آیین پیش‌بازار»'s routes** (SMB7-C, S2–S5): one and only one row per (account, broker day) whichever press writes
 * it — «تأیید پرپ» on the card, the No-Trade line, the finish — each column once; the No-Trade note written exactly
 * once; the finish refused before the line and idempotent after it; and the day that takes no routine refused with its
 * reason. **No second fact**: the card's press and the flow's writes land on the same row, and `confirmed_at` is in no
 * prep run, no schema and no backup.
 *
 * Red-proof, against this file alone: `noTradeDecision` answering WRITE always — "writes the No-Trade note exactly
 * once" failed (a second #note, the link refused).
 */
const NOW = new Date('2026-11-10T06:40:00Z') // 10:10 in Tehran
const TODAY = localDay(NOW)
let temp: TempDb
let accountId: string
let ids = 0
const newId = (): string => testId(`n${String((ids += 1))}`)

const app = (): Hono => new Hono().route(ROUTINE_PATH, routineRoutes({ db: temp.db, now: () => NOW, newId })).route(PREP_PATH, prepRoutes({ db: temp.db, now: () => NOW }))
const send = async (path: string, body?: unknown): Promise<Response> =>
  app().request(path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const day = (account = accountId, of = TODAY): string => `${ROUTINE_PATH}/accounts/${account}/days/${of}`
const rows = (): unknown[] => temp.db.prepare('SELECT * FROM day_routines').all()
const notes = (): number => (temp.db.prepare(`SELECT COUNT(*) AS n FROM cards WHERE kind = '${CARD_KINDS.NOTE.id}'`).get() as { n: number }).n
const LINE = { body: 'No-Trade: وسط رنج / خلاف روز / بعد از E-Gap' }
const FINISH = { skipped_steps: ['MORNING'], strength: 'STRONG' }

beforeEach(() => {
  temp = makeTempDb()
  // Bound to no login: the routine's day is his own local day, as the context's and the mood's are.
  accountId = createAccount(temp.db, makeAccount({ name: 'FeneFX' })).id
})
afterEach(() => { temp.cleanup() })

describe('«آیین پیش‌بازار» — one row per day, each column once', () => {
  it('reads an untouched day as offered, with no row — and, bound to no login, no 10:30 it can name', async () => {
    expect(await (await send(day())).json()).toEqual({ day: TODAY, refused: null, row: null, deadline_at: null })
  })

  it('names the broker’s 10:30 as an instant by the measured clock, and none on a refused day (UX-11 item 20)', async () => {
    const login = 53_238_766
    const brokerDay = '2026-11-10' // NOW is 08:40 on a +02:00 broker's clock, whatever this machine's own zone
    const bound = createAccount(temp.db, makeAccount({ id: newId(), name: 'Alpari', mt5_account_number: login })).id
    recordOffset(temp.db, { account_id: bound, login, broker_day: brokerDay, offset_minutes: 120, measured_at: '2026-11-10T06:00:00Z' })
    // 10:30 at +02:00 is 08:30 UTC.
    expect(await (await send(day(bound, brokerDay))).json()).toMatchObject({ refused: null, deadline_at: '2026-11-10T08:30:00.000Z' })
    expect(await (await send(day(bound, '2026-11-09'))).json()).toMatchObject({ refused: 'NOT_TODAY', deadline_at: null })
  })

  it('writes the No-Trade note exactly once — a second press answers the same row and writes no second card', async () => {
    const first = await send(`${day()}/no-trade`, LINE)
    expect(first.status).toBe(201)
    const { row } = (await first.json()) as { row: { no_trade_card_id: string } }
    expect(getCard(temp.db, row.no_trade_card_id)).toMatchObject({ kind: CARD_KINDS.NOTE.id, day: TODAY, body: LINE.body })
    const second = await send(`${day()}/no-trade`, { body: 'another line' })
    expect(second.status).toBe(200)
    expect(await second.json()).toMatchObject({ outcome: 'ALREADY', row: { no_trade_card_id: row.no_trade_card_id } })
    expect([notes(), rows().length]).toEqual([1, 1])
  })

  it('refuses the finish before the No-Trade line, and keeps a finished day as it was on a re-run', async () => {
    const early = await send(`${day()}/finish`, FINISH)
    expect(early.status).toBe(409)
    expect(rows()).toEqual([])
    await send(`${day()}/no-trade`, LINE)
    const finished = (await (await send(`${day()}/finish`, FINISH)).json()) as { outcome: string; row: Record<string, unknown> }
    expect(finished).toMatchObject({ outcome: 'WRITTEN', row: { strength: 'STRONG', skipped_steps: ['MORNING'] } })
    expect(Date.parse(String(finished.row.finished_at))).toBe(NOW.getTime())
    const again = await send(`${day()}/finish`, { skipped_steps: [], strength: null })
    expect(await again.json()).toEqual({ outcome: 'ALREADY', row: finished.row })
    expect(rows()).toHaveLength(1)
  })

  it('takes the card’s «تأیید پرپ» and the flow’s writes into the same row — no second fact anywhere', async () => {
    const card = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS, { id: newId(), day: TODAY, body: 'پرپ خودکار 09:30' }), 'as-recorded')
    const runId = newId()
    addPrepRun(temp.db, {
      id: runId, account_id: accountId, broker_day: TODAY, symbol: 'XAUUSD', label: 'UP', ratio_bp: 7100, move_atr_hundredths: 410, atr5_scaled: 427, atr1_scaled: 162,
      m5_bars: 102, computed_at_broker: `${TODAY}T09:30:00`, imported_at: INSTANT, source: 'indicator', card_id: card.id,
    }, [])
    expect((await send(`${PREP_PATH}/runs/${runId}/confirm`, { account_id: accountId })).status).toBe(200)
    await send(`${day()}/no-trade`, LINE)
    await send(`${day()}/finish`, FINISH)
    expect(rows()).toHaveLength(1)
    const [row] = rows() as { prep_confirmed_at: unknown; no_trade_card_id: unknown; finished_at: unknown }[]
    expect([typeof row?.prep_confirmed_at, typeof row?.no_trade_card_id, typeof row?.finished_at]).toEqual(['string', 'string', 'string'])
    expect(Object.keys(temp.db.prepare('SELECT * FROM prep_runs').get() as object)).not.toContain('confirmed_at')
    expect(Object.keys(PrepRunRowSchema.shape)).not.toContain('confirmed_at')
    const backup = exportJournal(temp.db, NOW)
    expect(backup.prep_runs?.map((run) => Object.keys(run).includes('confirmed_at'))).toEqual([false])
    expect(backup.day_routines).toHaveLength(1)
  })
})

describe('the day that takes no routine', () => {
  it('is refused with its reason: another day, a clock never measured, the simulator', async () => {
    expect(await (await send(day(accountId, '2026-11-09'))).json()).toMatchObject({ refused: 'NOT_TODAY' })
    expect((await send(`${day(accountId, '2026-11-09')}/no-trade`, LINE)).status).toBe(409)
    const bound = createAccount(temp.db, makeAccount({ id: newId(), name: 'Alpari', mt5_account_number: 53_238_766 })).id
    expect(await (await send(day(bound))).json()).toMatchObject({ refused: 'NO_CLOCK' })
    const sim = createAccount(temp.db, makeAccount({ id: newId(), name: 'Replay', account_type: 'SIM' })).id
    expect(await (await send(day(sim))).json()).toMatchObject({ refused: 'SIM' })
    expect((await send(`${day(sim)}/finish`, FINISH)).status).toBe(409)
    expect([rows(), notes()]).toEqual([[], 0])
  })

  it('is not found for an archived account', async () => {
    setAccountArchived(temp.db, accountId, INSTANT)
    expect((await send(day())).status).toBe(404)
    expect((await send(`${day()}/no-trade`, LINE)).status).toBe(404)
  })

  it('refuses a step the flow does not have, and an empty line', async () => {
    expect((await send(`${day()}/no-trade`, { body: '   ' })).status).toBe(400)
    expect((await send(`${day()}/finish`, { skipped_steps: ['NEWS'], strength: null })).status).toBe(400)
  })
})
