import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { DayPause } from '../../shared/schemas/day-pause.ts'
import { takeBackup } from '../backup/export.ts'
import { restoreBackup } from '../backup/restore.ts'
import { createCardWithBreakout } from '../repository/card-breakout.ts'
import { assertCreateAllowed } from '../repository/card-refusals.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { createCard, listAllCards } from '../repository/cards.ts'
import { endPause, listAllPauses } from '../repository/day-pauses.ts'
import { pauseFrom } from '../test-support/day-pause.ts'
import { makeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **While the day is paused, a new #plan is refused — at the server's one door, and nowhere else** (PAUSE-1, D-1119; plan
 * §6.2 I5 and I6; his ruling of 2026-11-25 15:42: "a pause stops new risk, not the journal"). `POST /api/cards` answers 409
 * `PAUSED` with the pause's end and writes nothing; every other kind is written as ever; and what is not his birth of a
 * plan — the day sync's plan (`day-sync.integration.test.ts`), the simulator's twin (`createCardWithBreakout`, what
 * `sim/player/hit.ts` calls), a restore — is never refused. The account here is bound to no login: his own clock.
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
let clock: Date

const DAY = '2026-11-02'

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  clock = new Date('2026-11-02T10:00:00+03:30')
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => clock,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
})
afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })

async function account(): Promise<string> {
  const response = await send('POST', '/api/accounts', { name: 'Alpari-25K', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })
  return ((await response.json()) as { id: string }).id
}
const post = (accountId: string, kind: string, more: Record<string, unknown> = {}) =>
  send('POST', '/api/cards', { account_id: accountId, kind, day: DAY, occurred_at: `${DAY}T10:00:00+03:30`, ...more })
/** Thirty minutes from the clock — the route that sets one is the day-mood sub-app's, on the live mount (`day-pause.integration`). */
const pause = (accountId: string): DayPause => pauseFrom(temp.db, accountId, clock, new Date(clock.getTime() + 30 * 60_000))

const TABLES = ['cards', 'card_revisions', 'reminders', 'signal_plans', 'breakout_snapshots', 'plan_chart_lines'] as const
const everything = () => Object.fromEntries(TABLES.map((table) => [table, temp.db.prepare(`SELECT * FROM ${table}`).all()]))

describe('I5 — POST /api/cards while the day is paused', () => {
  it('refuses a new #plan: 409 PAUSED with the pause\'s end, the English kept; nothing written', async () => {
    const id = await account()
    const paused = pause(id)
    const before = everything()
    const response = await post(id, 'PLAN', { body: 'Buy the sweep.' })
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: 'the day is paused — no new plan until the pause ends', refused: 'PAUSED', until: { span: 'TIMED', ends_at: paused.ends_at } })
    expect(everything()).toEqual(before)
  })

  it('on another day\'s tab too: the pause is the account\'s, now — never the card\'s day', async () => {
    const id = await account()
    pause(id)
    expect((await post(id, 'PLAN', { day: '2026-10-30', occurred_at: '2026-10-30T10:00:00+03:30' })).status).toBe(409)
    expect(listAllCards(temp.db)).toEqual([])
  })

  it('writes every other kind as ever — #analysis, #note with its reminder, #trade, #result, and a #note made under a plan', async () => {
    const id = await account()
    const plan = (await (await post(id, 'PLAN')).json()) as Card
    pause(id)
    for (const [kind, more] of [
      ['ANALYSIS', {}], ['TRADE', {}], ['RESULT', { profit_minor: 0, loss_minor: 3_000 }],
      ['NOTE', { body: 'Wait for London.', reminder: { due_at: '2026-11-02T12:00:00+03:30', repeat: 'none', channels: { browser: true, telegram: false } } }],
      ['NOTE', { body: 'Held through the news.', under_card_id: plan.id }],
    ] as const) {
      const response = await post(id, kind, more)
      expect(response.status, `${kind}: ${await response.clone().text()}`).toBe(201)
    }
    expect(listAllCards(temp.db).map((card) => card.kind).sort()).toEqual(['ANALYSIS', 'NOTE', 'NOTE', 'PLAN', 'RESULT', 'TRADE'])
  })

  it('once the pause has run out, the same plan writes — and one his play ended, at once', async () => {
    const id = await account()
    pause(id)
    clock = new Date('2026-11-02T10:30:00+03:30') // its planned end
    expect((await post(id, 'PLAN')).status).toBe(201)
    clock = new Date('2026-11-02T10:40:00+03:30')
    const second = pause(id)
    expect((await post(id, 'PLAN')).status).toBe(409)
    expect(endPause(temp.db, second.id, clock.toISOString(), 'OWNER')).toBe(true) // his play
    expect((await post(id, 'PLAN')).status).toBe(201)
  })
})

describe('I6 — what is not his birth of a plan is never refused by a pause', () => {
  it('createCard and createCardWithBreakout — the sync\'s and the simulator\'s player\'s way in — write a plan while paused', async () => {
    const id = await account()
    pause(id)
    expect((await post(id, 'PLAN')).status).toBe(409) // the pause is in force at this clock
    const plan = makeCard(id, { kind: 'PLAN', day: DAY, occurred_at: `${DAY}T10:01:00+03:30` })
    expect(() => { assertCreateAllowed(temp.db, plan, 'live') }).not.toThrow()
    createCardWithBreakout(temp.db, plan, { by: 'system' })
    createCard(temp.db, makeCard(id, { kind: 'PLAN', day: DAY }), BY_OWNER)
    expect(listAllCards(temp.db).map((card) => card.kind)).toEqual(['PLAN', 'PLAN'])
  })

  it('a restore puts his plans back while a pause is in force — the restored pause with them', async () => {
    const id = await account()
    expect((await post(id, 'PLAN')).status).toBe(201)
    pause(id)
    const { name } = takeBackup(temp.db, temp.backupsRoot, temp.mediaRoot, clock).backup
    restoreBackup(temp.db, temp.backupsRoot, temp.mediaRoot, clock, name)
    expect(listAllCards(temp.db).map((card) => card.kind)).toEqual(['PLAN'])
    expect(listAllPauses(temp.db)).toHaveLength(1)
    expect((await post(id, 'PLAN')).status).toBe(409)
  })
})
