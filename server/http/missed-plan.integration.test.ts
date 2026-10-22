import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { recordOffset } from '../repository/broker-clock-offsets.ts'
import { BY_OWNER, listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard, updateCard } from '../repository/cards.ts'
import { listOpenPlans } from '../repository/open-plans.ts'
import type { BarsSource } from '../terminal/bars-source.ts'
import { createTerminalSource } from '../terminal/connector.ts'
import { makeAccount, makeCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'
import type { MissedVerdict } from './missed-verdict.ts'
import { mountTerminal } from './terminal.ts'

/**
 * **«از دست رفت» and what it would have done, over http** (GREEN-3 B, D-684, D-685) — the journal's mark and its undo,
 * and the terminal's verdict read from a stand-in bars source. The bars are made up for the test (rule 18).
 *
 * FeneFX's clock is UTC+3: a plan written at 10:28:20 Tehran (06:58:20 UTC) is 09:58:20 on the broker's clock, so its
 * window opens on the 09:59 bar, and the broker day ends at 21:00 UTC.
 *
 * Red-proofs, each against this file alone: the mark allowed on a recorded plan; a missed plan left in the open plans;
 * the verdict written with no bars (NEITHER); the verdict read again once kept; the undo leaving the verdict behind.
 */
const LOGIN = 96_440
const WRITTEN = '2026-10-21T10:28:20+03:30'
const BROKER = (hhmm: string): number => Date.parse(`2026-10-21T${hhmm}:00Z`) / 1000
const NOON = new Date('2026-10-21T09:30:00Z') // 12:30 on the broker's clock — the day still running
const DAY_OVER = new Date('2026-10-21T21:00:00Z')

/** Sell limit 4160.00, stop 4165.00, target 4150.00. */
const PLAN = { kind: 'PLAN', timeframe: 'M5', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 416_000, stop_price_scaled: 416_500, target_price_scaled: 415_000, occurred_at: WRITTEN, day: '2026-10-21' } as const

type Bar = { time: number; high_scaled: number; low_scaled: number }
const TO_TARGET: Bar[] = [
  { time: BROKER('09:59'), high_scaled: 415_900, low_scaled: 415_700 },
  { time: BROKER('10:00'), high_scaled: 416_020, low_scaled: 415_950 }, // in
  { time: BROKER('10:01'), high_scaled: 415_960, low_scaled: 414_990 }, // the target
]
const NEVER_IN: Bar[] = [{ time: BROKER('09:59'), high_scaled: 415_900, low_scaled: 415_700 }]

let temp: TempDb
let now: Date
let bars: Bar[]
let asked: number
beforeEach(() => { temp = makeTempDb(); now = NOON; bars = TO_TARGET; asked = 0 })
afterEach(() => { temp.cleanup() })

const source: BarsSource = {
  readBars(symbol, from, to) {
    asked += 1
    return Promise.resolve({ state: 'present', snapshot: { symbol, timeframe: 'M1', price_scale: 100, bars: bars.filter((bar) => bar.time >= from && bar.time <= to) } })
  },
}

function app() {
  const built = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => now })
  mountTerminal(built, createTerminalSource('http://127.0.0.1:9'), temp.db, () => now, undefined, source) // the verdict reads bars, never the terminal
  return built
}

function plan(): Card {
  const account = createAccount(temp.db, makeAccount({ name: 'FeneFX', mt5_account_number: LOGIN }))
  recordOffset(temp.db, { account_id: account.id, login: LOGIN, broker_day: '2026-10-20', offset_minutes: 180, measured_at: '2026-10-20T12:00:00+03:30' })
  return createCard(temp.db, makeCard(account.id, PLAN), BY_OWNER)
}

const mark = (id: string) => app().request(`/api/cards/${id}/missed`, { method: 'POST' })
const unmark = (id: string) => app().request(`/api/cards/${id}/missed`, { method: 'DELETE' })
const verdict = async (id: string): Promise<{ status: number; body: MissedVerdict }> => {
  const response = await app().request(`/api/terminal/missed-verdict/${id}`, { method: 'POST' })
  return { status: response.status, body: (await response.json()) as MissedVerdict }
}

describe('«از دست رفت»', () => {
  it('marks an open plan at the server’s instant, takes it off the open plans, and writes a line of its history', async () => {
    const { id, account_id } = plan()
    expect(listOpenPlans(temp.db, account_id).map((card) => card.id)).toEqual([id])

    const response = await mark(id)

    expect(response.status).toBe(201)
    expect(getCard(temp.db, id)).toMatchObject({ missed_at: '2026-10-21T09:30:00.000Z', hypo_outcome: null, hypo_at: null })
    expect(listOpenPlans(temp.db, account_id)).toEqual([])
    expect(listRevisions(temp.db, id).flatMap((revision) => revision.changes)).toContainEqual({ field: 'plan_closure', from: null, to: 'MISSED' })
  })

  it('refuses a second mark, and a plan a trade was recorded from', async () => {
    const missed = plan()
    await mark(missed.id)
    expect((await mark(missed.id)).status).toBe(400)

    const taken = createCard(temp.db, makeCard(missed.account_id, PLAN), BY_OWNER)
    createCard(temp.db, makeTradeCard(missed.account_id, { from_plan_card_id: taken.id, day: '2026-10-21' }), BY_OWNER)
    expect((await mark(taken.id)).status).toBe(400)
    expect(getCard(temp.db, taken.id)?.missed_at).toBeNull()
  })

  it('is undone whole — the mark and the verdict — and refuses an undo of a plan not marked', async () => {
    const { id, account_id } = plan()
    await mark(id)
    await verdict(id)
    expect(getCard(temp.db, id)?.hypo_outcome).toBe('TARGET')

    expect((await unmark(id)).status).toBe(200)
    expect(getCard(temp.db, id)).toMatchObject({ missed_at: null, hypo_outcome: null, hypo_at: null })
    expect(listOpenPlans(temp.db, account_id).map((card) => card.id)).toEqual([id])
    expect((await unmark(id)).status).toBe(400)
  })
})

describe('what it would have done', () => {
  it('reads the verdict and the bar that decided it, keeps it, and never asks again', async () => {
    const { id } = plan()
    await mark(id)

    expect(await verdict(id)).toEqual({ status: 200, body: { state: 'read', outcome: 'TARGET', at: '2026-10-21T07:01:00.000Z' } })
    expect(getCard(temp.db, id)).toMatchObject({ hypo_outcome: 'TARGET', hypo_at: '2026-10-21T07:01:00.000Z' })
    bars = NEVER_IN
    expect((await verdict(id)).body).toEqual({ state: 'read', outcome: 'TARGET', at: '2026-10-21T07:01:00.000Z' })
    expect(asked).toBe(1)
  })

  it('writes nothing without bars — never NEITHER — and reads them when they come', async () => {
    const { id } = plan()
    await mark(id)
    bars = []
    now = DAY_OVER
    expect((await verdict(id)).body).toEqual({ state: 'unread', reason: 'no-bars' })
    expect(getCard(temp.db, id)?.hypo_outcome).toBeNull()

    bars = NEVER_IN
    expect((await verdict(id)).body).toEqual({ state: 'read', outcome: 'NEITHER', at: '2026-10-21T20:59:00.000Z' })
  })

  it('stays undecided while the broker day runs and nothing was touched', async () => {
    const { id } = plan()
    await mark(id)
    bars = NEVER_IN
    expect((await verdict(id)).body).toEqual({ state: 'unread', reason: 'undecided' })
    expect(getCard(temp.db, id)?.hypo_outcome).toBeNull()
  })

  /** `data-integrity-reviewer` (GREEN-3) #1: a plan marked missed and then taken is not a missed setup — nothing is read. */
  it('reads nothing for a plan taken after it was marked missed', async () => {
    const { id, account_id } = plan()
    await mark(id)
    createCard(temp.db, makeTradeCard(account_id, { from_plan_card_id: id, day: '2026-10-21' }), BY_OWNER)
    expect((await verdict(id)).status).toBe(409)
    expect(asked).toBe(0)
    expect(getCard(temp.db, id)?.hypo_outcome).toBeNull()
  })

  /** `data-integrity-reviewer` (GREEN-3) #2: a verdict read from levels he then changed is cleared, and read again. */
  it('clears the verdict when a level it was read from is edited, and keeps it for an edit of his words', async () => {
    const { id } = plan()
    await mark(id)
    await verdict(id)
    updateCard(temp.db, id, { body: 'still the same plan' }, '2026-10-21T13:00:00+03:30', BY_OWNER)
    expect(getCard(temp.db, id)?.hypo_outcome).toBe('TARGET')
    updateCard(temp.db, id, { target_price_scaled: 414_000 }, '2026-10-21T13:01:00+03:30', BY_OWNER)
    expect(getCard(temp.db, id)).toMatchObject({ missed_at: '2026-10-21T09:30:00.000Z', hypo_outcome: null, hypo_at: null })
  })

  it('refuses a plan not marked missed', async () => {
    const { id } = plan()
    expect((await verdict(id)).status).toBe(409)
    expect(asked).toBe(0)
  })
})
