import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { linkTradeToPlan } from '../repository/card-link.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { deleteCard } from '../repository/deleted-cards.ts'
import { getVoices, saveVoice } from '../repository/guard-settings.ts'
import { listFreshPlanTrades } from '../repository/plan-fills.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createFillVoice, type FillDoor } from './fill-voice.ts'
import { loopTick } from './loop.ts'

/**
 * **A plan's fill is heard, against a real journal** (DESK-NOTIFY-1 part B, D-1098; the plan's §6 F-1 … F-11): the read
 * (`listFreshPlanTrades`) and the listener as `server/live/mount.ts` wires them, the door a recording stand-in (the window
 * is off in every test journal). And the one claim data-integrity-reviewer reads: **after the write, a reader only** —
 * run by `loopTick` in a `finally` after the guard's tick, handed read functions and no `Db`.
 *
 * Also EXEC-CANCEL-2's plan §14, given to this item: a plan's fill is announced whether a cancel of its order was pending,
 * refused or being retried — the listener never reads the executor's ledger.
 *
 * Red-proofed against this file alone: the listener after the guard's `await` instead of in its `finally` (F-9 red).
 */
const originalTz = process.env.TZ
beforeAll(() => { process.env.TZ = 'Asia/Tehran' })
afterAll(() => { process.env.TZ = originalTz })

let temp: TempDb
let accountId: string
beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ name: 'Alpari-Demo', mt5_account_number: 53_270_668 })).id
})
afterEach(() => {
  temp.cleanup()
})

const START = Date.parse('2026-11-24T14:00:00+03:30')
const NOW = new Date('2026-11-24T14:22:21+03:30')
const AT = '2026-11-24T14:00:00+03:30'

function aPlan(overrides: Partial<Card> = {}): Card {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { day: '2026-11-24', ...overrides }), BY_OWNER)
}

/** A #trade as the guard's recording writes one: its deal's ticket and stamp, a second after the deal. */
function aFill(plan: Card | null, ticket: string, overrides: Partial<Card> = {}): Card {
  return createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE, {
    day: '2026-11-24', from_plan_card_id: plan?.id ?? null, mt5_ticket: ticket, volume_lots_hundredths: 8,
    occurred_at: '2026-11-24T14:22:17.000+03:30', mt5_broker_time: '2026-11-24T12:52:17', created_at: '2026-11-24T14:22:18.019+03:30', ...overrides,
  }), BY_OWNER)
}

function listener(door: FillDoor = { say: () => undefined }) {
  const said: Parameters<FillDoor['say']>[0][] = []
  const voice = createFillVoice({
    freshPlanTrades: (sinceMs) => listFreshPlanTrades(temp.db, sinceMs), soundOn: (id) => getVoices(temp.db, id).fill_sound === 1,
    door: { say: (request) => { said.push(request); door.say(request) } }, language: () => 'fa', startedAtMs: START,
  })
  return { said, hear: (at: Date = NOW) => { voice.afterGuard(at) } }
}

describe('a plan’s fill, heard once', () => {
  it('F-1: a #trade written from a plan after the start, its deal seconds old — one window, one line, the chime; then nothing', () => {
    const plan = aPlan()
    aFill(plan, 'DEAL:360012132')
    const { said, hear } = listener()
    hear()
    hear(new Date(NOW.getTime() + 5_000))
    expect(said).toEqual([{ lines: [`14:22 · پر شد · XAUUSD خرید 0.08 · ${plan.ref ?? ''}`], quiet: '12:52 بروکر', mark: 'none', stay: 'until-closed', sound: 'fill' }])
  })

  it('F-2: two plans filled in one tick — one window, two lines, one chime', () => {
    aFill(aPlan(), 'DEAL:360012132')
    aFill(aPlan(), 'DEAL:360012140', { volume_lots_hundredths: 16, occurred_at: '2026-11-24T14:22:17.500+03:30' })
    const { said, hear } = listener()
    hear()
    expect(said).toHaveLength(1)
    expect(said[0]?.lines).toHaveLength(2)
  })

  it('a two-target plan’s halves filled in one tick — one window, a line each, one chime (PLAN-PARTS-2, D-1240)', () => {
    const plan = aPlan()
    aFill(plan, 'DEAL:360012132', { volume_lots_hundredths: 9 })
    aFill(plan, 'DEAL:360012133')
    const { said, hear } = listener()
    hear()
    hear(new Date(NOW.getTime() + 5_000))
    expect(said.map((one) => one.lines)).toEqual([[`14:22 · پر شد · XAUUSD خرید 0.09 · ${plan.ref ?? ''}`, `14:22 · پر شد · XAUUSD خرید 0.08 · ${plan.ref ?? ''}`]])
  })

  it('F-3 / F-4 / F-5: a trade with no plan, a #trade he typed (no deal’s ticket), a deleted one — no sound', () => {
    aFill(null, 'DEAL:360012132')
    aFill(aPlan(), 'POSITION:360012133')
    const binned = aFill(aPlan(), 'DEAL:360012134')
    deleteCard(temp.db, binned.id, AT)
    const { said, hear } = listener()
    hear()
    expect(said).toEqual([])
  })

  it('F-6: his switch off — nothing; on again — the next fill is heard', () => {
    saveVoice(temp.db, accountId, 'fill_sound', false, AT)
    aFill(aPlan(), 'DEAL:360012132')
    const { said, hear } = listener()
    hear()
    expect(said).toEqual([])
    saveVoice(temp.db, accountId, 'fill_sound', true, AT)
    aFill(aPlan(), 'DEAL:360012150', { occurred_at: '2026-11-24T14:23:00.000+03:30', created_at: '2026-11-24T14:23:01.000+03:30' })
    hear(new Date('2026-11-24T14:23:03+03:30'))
    expect(said.map((one) => one.lines.length)).toEqual([1])
  })

  it('F-11: a fill seen while the switch was off is not said once it is on', () => {
    saveVoice(temp.db, accountId, 'fill_sound', false, AT)
    aFill(aPlan(), 'DEAL:360012132')
    const { said, hear } = listener()
    hear()
    saveVoice(temp.db, accountId, 'fill_sound', true, AT)
    hear(new Date(NOW.getTime() + 5_000))
    expect(said).toEqual([])
  })

  it('F-10: the same deal’s card made again with a new id (a restore inside the two minutes) — not said again', () => {
    const plan = aPlan()
    const first = aFill(plan, 'DEAL:360012132')
    const { said, hear } = listener()
    hear()
    deleteCard(temp.db, first.id, AT)
    aFill(plan, 'DEAL:360012132', { created_at: '2026-11-24T14:22:25.000+03:30' })
    hear(new Date(NOW.getTime() + 5_000))
    expect(said).toHaveLength(1)
  })

  it('a trade written with no plan and linked a tick later (a hand-placed order, its plan named after) — heard then, inside the two minutes', () => {
    const trade = aFill(null, 'DEAL:360012132')
    const { said, hear } = listener()
    hear()
    expect(said).toEqual([])
    linkTradeToPlan(temp.db, trade.id, aPlan().id, '2026-11-24T14:22:24+03:30', BY_OWNER)
    hear(new Date(NOW.getTime() + 5_000))
    expect(said).toHaveLength(1)
  })

  it('a plan in the bin still names the fill it made — the plan side reads every state', () => {
    const plan = aPlan()
    aFill(plan, 'DEAL:360012132')
    deleteCard(temp.db, plan.id, AT)
    const { said, hear } = listener()
    hear()
    expect(said).toHaveLength(1)
  })
})

describe('the fill after a cancel (EXEC-CANCEL-2’s plan §14)', () => {
  it.each([
    ['pending', null],
    ['refused', 'SEND_FAILED'],
  ])('a plan’s fill is heard while a cancel of its order is %s', (_state, refusal) => {
    const plan = aPlan()
    temp.db.prepare(
      `INSERT INTO executor_orders (id, account_id, plan_card_id, login, status, refusal, retcode, risk_minor, expires_broker, order_ticket,
         position_ticket, cancel_id, cancel_reason, cancel_refusal, cancel_at, last_ack_n, created_at, updated_at)
       VALUES ('ord00001', @account, @plan, 53270668, 'PLACED', NULL, NULL, 5200, '2026-11-24T15:00:00', 'ORDER:405048097', NULL,
         'cancel01', 'OWNER', @refusal, '2026-11-24T10:52:10.000Z', 1, '2026-11-24T10:40:00.000Z', '2026-11-24T10:52:10.000Z')`,
    ).run({ account: accountId, plan: plan.id, refusal })
    aFill(plan, 'DEAL:360012132')
    const { said, hear } = listener()
    hear()
    expect(said).toHaveLength(1)
  })
})

describe('after the write, a reader only', () => {
  it('F-9: the guard writes the trade and then throws — the fill is still heard in the same loop tick', async () => {
    const plan = aPlan()
    const reported: unknown[] = []
    const { said, hear } = listener()
    const tick = loopTick({
      passes: [], on: true, report: (cause) => reported.push(cause), after: [() => { hear() }],
      guard: { tick: async () => { aFill(plan, 'DEAL:360012132'); await Promise.resolve(); throw new Error('the alerts transaction failed after recording') } },
    })
    await expect(tick()).rejects.toThrow('after recording')
    expect(said).toHaveLength(1)
  })

  it('F-7: a door that throws is reported by the loop; the next tick works; the trade is untouched', async () => {
    const plan = aPlan()
    const trade = aFill(plan, 'DEAL:360012132')
    const before = temp.db.prepare('SELECT * FROM cards WHERE id = ?').get(trade.id)
    const reported: unknown[] = []
    let broken = true
    const { said, hear } = listener({ say: () => { if (broken) throw new Error('no window') } })
    const tick = loopTick({ passes: [], on: false, guard: { tick: () => Promise.resolve() }, report: (cause) => reported.push(cause), after: [() => { hear() }] })
    await tick()
    broken = false
    aFill(plan, 'DEAL:360012160', { occurred_at: '2026-11-24T14:22:19.000+03:30', created_at: '2026-11-24T14:22:20.000+03:30' })
    await tick()
    expect(reported).toHaveLength(1)
    expect(said.map((one) => one.lines.length)).toEqual([1, 1])
    expect(temp.db.prepare('SELECT * FROM cards WHERE id = ?').get(trade.id)).toEqual(before)
  })

  it('F-8: the listener is handed no `Db` and imports no repository — it has no way to write', () => {
    const source = readFileSync(fileURLToPath(new URL('./fill-voice.ts', import.meta.url)), 'utf8')
    expect(source).not.toMatch(/from '\.\.\/repository\//)
    expect(source).not.toMatch(/from '\.\.\/db\//)
    expect(source).not.toMatch(/^import[^\n]*\bDb\b/m)
    expect(source).not.toMatch(/:\s*Db\b/)
  })
})
