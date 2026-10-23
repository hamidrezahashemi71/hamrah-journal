import { randomUUID } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import type { StalePlan } from '../../shared/schemas/plan-sweep.ts'
import { createApp } from '../http/app.ts'
import type { MissedVerdict } from '../http/missed-verdict.ts'
import { mountTerminal } from '../http/terminal.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER, listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { saveExecRules } from '../repository/guard-settings.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import { reopenPlan, withdrawPlan } from '../repository/plan-closures.ts'
import { lastMissedAt, unmarkMissed } from '../repository/plan-missed.ts'
import { listAllPlanSweeps, listClosingSweepsOfCards } from '../repository/plan-sweeps.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import { createTerminalSource } from '../terminal/connector.ts'
import { INSTANT, makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createSweepPass } from './pass.ts'

/**
 * **A #plan is day-scoped** (PLAN-SWEEP; owner 2026-10-22 14:23) — yesterday's open plans listed at the day's first open,
 * decided by his answer or by his AUTO mode, and nothing else touched. The bars are made up for the test (rule 18).
 *
 * FeneFX's clock is UTC+3: its broker day 2026-10-21 ends at 21:00 UTC. A second account on UTC+2 is still on 10-21
 * until 22:00 UTC — so one instant is "a new day" for one account and not for the other.
 *
 * Red-proofs, each against this file alone: today's plan listed; KEPT listed again the same day; an AUTO tick deciding a
 * second time; the sweep's MISSED opening «حس جبران؟»; a partial answer writing some of its choices.
 */
const FENE = 96_440
const OTHER = 61_000_001
const WRITTEN = '2026-10-21T10:28:20+03:30' // 09:58:20 on FeneFX's clock
const BROKER = (day: string, hhmm: string): number => Date.parse(`${day}T${hhmm}:00Z`) / 1000
const LAST_MINUTE = new Date('2026-10-21T20:59:00Z') // 23:59 at FeneFX
const NEXT_MORNING = new Date('2026-10-21T21:30:00Z') // 00:30 on 10-22 at FeneFX, 23:30 on 10-21 on UTC+2
const LATER = new Date('2026-10-22T21:30:00Z') // 00:30 on 10-23 at FeneFX

/** Sell limit 4160.00, stop 4165.00, target 4150.00 — on 10-21. */
const LEVELS = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 416_000, stop_price_scaled: 416_500, target_price_scaled: 415_000 } as const
type Bar = { time: number; high_scaled: number; low_scaled: number }
const TO_TARGET: Bar[] = [
  { time: BROKER('2026-10-21', '10:00'), high_scaled: 416_020, low_scaled: 415_950 },
  { time: BROKER('2026-10-21', '10:01'), high_scaled: 415_960, low_scaled: 414_990 },
  // The next day's bars would say STOP — the verdict must never read them.
  { time: BROKER('2026-10-22', '08:00'), high_scaled: 416_600, low_scaled: 416_000 },
]

let temp: TempDb
let now: Date
beforeEach(() => { temp = makeTempDb(); now = NEXT_MORNING })
afterEach(() => { temp.cleanup() })

const bars: BarsSource = {
  readBars(symbol, from, to) {
    return Promise.resolve({ state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 100, bars: TO_TARGET.filter((bar) => bar.time >= from && bar.time <= to) } })
  },
}

function app() {
  const built = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => now })
  mountTerminal(built, createTerminalSource('http://127.0.0.1:9'), temp.db, () => now, undefined, bars)
  return built
}

function account(login = FENE, offset = 180): string {
  const made = createAccount(temp.db, makeAccount({ mt5_account_number: login }))
  recordOffset(temp.db, { account_id: made.id, login, broker_day: '2026-10-20', offset_minutes: offset, measured_at: '2026-10-20T12:00:00+03:30' })
  return made.id
}

const plan = (accountId: string, more: Partial<Card> = {}): Card =>
  createCard(temp.db, makeCard(accountId, { ...LEVELS, occurred_at: WRITTEN, day: '2026-10-21', ...more }), BY_OWNER)

async function stale(accountId: string): Promise<{ today: string | null; mode: string; plans: StalePlan[] }> {
  const response = await app().request(`/api/accounts/${accountId}/stale-plans`)
  expect(response.status).toBe(200)
  return (await response.json()) as { today: string | null; mode: string; plans: StalePlan[] }
}

const answer = (accountId: string, choices: { card_id: string; choice: string }[]) =>
  app().request(`/api/accounts/${accountId}/stale-plans`, { method: 'POST', body: JSON.stringify({ choices }), headers: { 'content-type': 'application/json' } })

describe('the broker day turns per account', () => {
  it('lists yesterday’s plan only once that account’s own day has turned', async () => {
    const fene = account()
    const other = account(OTHER, 120)
    const mine = plan(fene)
    const theirs = plan(other)

    now = LAST_MINUTE
    expect((await stale(fene)).plans).toEqual([])

    now = NEXT_MORNING
    const fresh = await stale(fene)
    expect(fresh.today).toBe('2026-10-22')
    expect(fresh.plans.map((row) => row.card_id)).toEqual([mine.id])
    expect(fresh.plans[0]).toMatchObject({ plan_day: '2026-10-21', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 416_000 })
    expect((await stale(other)).plans).toEqual([]) // still 10-21 on UTC+2
    now = new Date('2026-10-21T22:30:00Z')
    expect((await stale(other)).plans.map((row) => row.card_id)).toEqual([theirs.id])
  })

  it('names no today, and lists nothing, for a login whose clock was never measured', async () => {
    const unmeasured = createAccount(temp.db, makeAccount({ mt5_account_number: 7 })).id
    plan(unmeasured)
    expect(await stale(unmeasured)).toEqual({ today: null, mode: 'ASK', plans: [] })
  })
})

describe('only OPEN plans of earlier days', () => {
  it('leaves out today’s plan, a withdrawn one, a recorded one, a missed one, one holding a broker order, and a deleted one', async () => {
    const fene = account()
    const open = plan(fene)
    plan(fene, { occurred_at: '2026-10-22T09:00:00+03:30', day: '2026-10-22' })
    const withdrawn = plan(fene)
    withdrawPlan(temp.db, withdrawn.id, { id: randomUUID(), at: INSTANT }, BY_OWNER)
    const recorded = plan(fene)
    createCard(temp.db, makeTradeCard(fene, { from_plan_card_id: recorded.id, day: '2026-10-21' }), BY_OWNER)
    const missed = plan(fene)
    await app().request(`/api/cards/${missed.id}/missed`, { method: 'POST' })
    plan(fene, { mt5_ticket: 'ORDER:385816903' })
    const deleted = plan(fene)
    await app().request(`/api/cards/${deleted.id}`, { method: 'DELETE' })

    expect((await stale(fene)).plans.map((row) => row.card_id)).toEqual([open.id])
  })
})

describe('his answer', () => {
  it('withdraws, marks missed and keeps — one row each, and the plans’ own writers did the closing', async () => {
    const fene = account()
    const [a, b, c] = [plan(fene), plan(fene), plan(fene)]
    const response = await answer(fene, [{ card_id: a.id, choice: 'WITHDRAWN' }, { card_id: b.id, choice: 'MISSED' }, { card_id: c.id, choice: 'KEPT' }])
    expect(response.status).toBe(201)

    expect(listOpenPlans(temp.db, fene).map((card) => card.id)).toEqual([c.id])
    expect(getCard(temp.db, b.id)?.missed_at).toBe(NEXT_MORNING.toISOString())
    expect(listAllPlanSweeps(temp.db).map((row) => [row.card_id, row.choice, row.actor, row.broker_day]).sort()).toEqual(
      [[a.id, 'WITHDRAWN', 'owner', '2026-10-22'], [b.id, 'MISSED', 'owner', '2026-10-22'], [c.id, 'KEPT', 'owner', '2026-10-22']].sort(),
    )
    expect(listRevisions(temp.db, a.id)[0]?.actor).toBe('owner')
  })

  it('reads the missed plan’s verdict from ITS OWN day’s bars, not the day it was decided on', async () => {
    const fene = account()
    const missed = plan(fene)
    await answer(fene, [{ card_id: missed.id, choice: 'MISSED' }])
    const response = await app().request(`/api/terminal/missed-verdict/${missed.id}`, { method: 'POST' })
    const verdict = (await response.json()) as MissedVerdict
    expect(verdict).toMatchObject({ state: 'read', outcome: 'TARGET' })
  })

  it('a kept plan is not listed again the same day, and is listed again the next', async () => {
    const fene = account()
    const kept = plan(fene)
    await answer(fene, [{ card_id: kept.id, choice: 'KEPT' }])
    expect((await stale(fene)).plans).toEqual([])
    now = LATER
    expect((await stale(fene)).plans.map((row) => row.card_id)).toEqual([kept.id])
  })

  it('is refused whole when it leaves a listed plan out or names one not listed — nothing written', async () => {
    const fene = account()
    const [a, b] = [plan(fene), plan(fene)]
    const today = plan(fene, { occurred_at: '2026-10-22T09:00:00+03:30', day: '2026-10-22' })
    expect((await answer(fene, [{ card_id: a.id, choice: 'WITHDRAWN' }])).status).toBe(409)
    expect((await answer(fene, [{ card_id: a.id, choice: 'WITHDRAWN' }, { card_id: b.id, choice: 'KEPT' }, { card_id: today.id, choice: 'KEPT' }])).status).toBe(409)
    expect(listOpenPlans(temp.db, fene)).toHaveLength(3)
    expect(listAllPlanSweeps(temp.db)).toEqual([])
  })
})

describe('AUTO modes', () => {
  it('decide at the turn of the day, once, as the system — and a second tick finds nothing', () => {
    const fene = account()
    saveExecRules(temp.db, fene, { executor_enabled: 0, stale_plans: 'AUTO_WITHDRAW' }, INSTANT)
    const old = plan(fene)
    const pass = createSweepPass({ db: temp.db, newId: randomUUID })

    expect(pass.tick(LAST_MINUTE)).toBe(0)
    expect(pass.tick(NEXT_MORNING)).toBe(1)
    expect(pass.tick(NEXT_MORNING)).toBe(0)
    expect(pass.tick(LATER)).toBe(0)
    expect(listOpenPlans(temp.db, fene)).toEqual([])
    expect(listAllPlanSweeps(temp.db)).toEqual([expect.objectContaining({ card_id: old.id, choice: 'WITHDRAWN', actor: 'system' })])
    expect(listRevisions(temp.db, old.id)[0]?.actor).toBe('system')
  })

  it('AUTO_MISSED marks it missed, and ASK leaves the plan for the dialog', () => {
    const missedAccount = account()
    const askAccount = account(OTHER, 180)
    saveExecRules(temp.db, missedAccount, { executor_enabled: 0, stale_plans: 'AUTO_MISSED' }, INSTANT)
    const marked = plan(missedAccount)
    const asked = plan(askAccount)
    expect(createSweepPass({ db: temp.db, newId: randomUUID }).tick(NEXT_MORNING)).toBe(1)
    expect(getCard(temp.db, marked.id)?.missed_at).not.toBeNull()
    expect(listOpenPlans(temp.db, askAccount).map((card) => card.id)).toEqual([asked.id])
  })
})

describe('a decision taken back (data-integrity-reviewer, M7)', () => {
  it('a reopened plan is swept again the same day without an error, and its old row no longer reads as in force', () => {
    const fene = account()
    saveExecRules(temp.db, fene, { executor_enabled: 0, stale_plans: 'AUTO_WITHDRAW' }, INSTANT)
    const old = plan(fene)
    const reported: unknown[] = []
    const pass = createSweepPass({ db: temp.db, newId: randomUUID, report: (cause) => reported.push(cause) })
    expect(pass.tick(NEXT_MORNING)).toBe(1)
    expect(listClosingSweepsOfCards(temp.db, [old.id])).toHaveLength(1)

    reopenPlan(temp.db, old.id, BY_OWNER, INSTANT)
    expect(listClosingSweepsOfCards(temp.db, [old.id])).toEqual([])
    now = new Date(NEXT_MORNING.getTime() + 60_000)
    expect(pass.tick(now)).toBe(1)
    expect(reported).toEqual([])
    expect(listClosingSweepsOfCards(temp.db, [old.id])).toHaveLength(1)
  })

  it('a sweep mark taken back and marked again by him is his — it opens «حس جبران؟»', async () => {
    const fene = account()
    saveExecRules(temp.db, fene, { executor_enabled: 0, stale_plans: 'AUTO_MISSED' }, INSTANT)
    const old = plan(fene)
    createSweepPass({ db: temp.db, newId: randomUUID }).tick(NEXT_MORNING)
    saveExecRules(temp.db, fene, { executor_enabled: 0, stale_plans: 'ASK' }, INSTANT)
    unmarkMissed(temp.db, old.id, INSTANT, BY_OWNER)
    expect(listClosingSweepsOfCards(temp.db, [old.id])).toEqual([])
    now = new Date('2026-10-22T06:00:00Z')
    await app().request(`/api/cards/${old.id}/missed`, { method: 'POST' })
    expect(lastMissedAt(temp.db, fene)).toBe('2026-10-22T06:00:00.000Z')
  })
})

describe('«حس جبران؟» after a sweep (D-705)', () => {
  it('a plan the sweep marked missed never opens it; his own «از دست رفت» on today’s plan still does', async () => {
    const fene = account()
    saveExecRules(temp.db, fene, { executor_enabled: 0, stale_plans: 'AUTO_MISSED' }, INSTANT)
    plan(fene)
    createSweepPass({ db: temp.db, newId: randomUUID }).tick(NEXT_MORNING)
    expect(lastMissedAt(temp.db, fene)).toBeNull()

    const todays = plan(fene, { occurred_at: '2026-10-22T09:00:00+03:30', day: '2026-10-22' })
    now = new Date('2026-10-22T06:00:00Z')
    await app().request(`/api/cards/${todays.id}/missed`, { method: 'POST' })
    expect(lastMissedAt(temp.db, fene)).toBe('2026-10-22T06:00:00.000Z')
  })
})
