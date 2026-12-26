import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { MistakeSuspect } from '../../shared/mistakes/suspects/index.ts'
import { NO_FIGURES } from '../../shared/schemas/breakout.ts'
import { EXCURSION_TIMEFRAME } from '../../shared/schemas/excursion-facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { PlanSources } from '../../shared/schemas/plan-sources.ts'
import { createAccount } from '../repository/accounts.ts'
import { addPendingBreakout, fillBreakout, stampBreakoutOutcome } from '../repository/breakout-snapshots.ts'
import { fillExcursions } from '../repository/card-excursion.ts'
import { AS_RECORDED, BY_OWNER } from '../repository/card-revisions.ts'
import { createCard } from '../repository/cards.ts'
import { firstValuesOf, firstValuesOfCards } from '../repository/day-plans.ts'
import { insertExecutorOrder } from '../repository/executor-orders.ts'
import { listInstruments } from '../repository/instruments.ts'
import { recordLevelMoves } from '../repository/level-moves.ts'
import { INSTANT, makeAccount, makeCard, makeResultCard, makeTradeCard, POSITION, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **The suggested mistakes ride the day read, and the read writes nothing** (SMB7-A, D-927). His plan of the day before,
 * built on 4394.12 with ATR 1.50, stop 4389.41, target 4403.54 (2.00R); today's trade from it filled at 4396.52 (1.60
 * ATR late), its stop widened once, closed by hand at 10:30 short of the target — and the plan's 1.5R came at 10:32.
 *
 * Red-proofs, each run against this file alone: the plans read from the day's own cards (yesterday's plan lost); the
 * batch read of revision 0 dropping the restore rule; one statement per card — each turned a case below red.
 */
const YESTERDAY = '2026-11-02'
const DAY = '2026-11-03'
const SOURCES: PlanSources = {
  symbol: 'XAUUSD', direction: 'LONG', atr_scaled: 150, family: 'BLSH', level: { source: 'PREV_DAY_LOW', scaled: 439_412 },
  structure_scaled: null, stop: null, target: null, lots_hundredths: 2, grade: { rule: 'B', reason: 'RANGE' }, proposal: null,
}

let temp: TempDb
let app: ReturnType<typeof createApp>
beforeEach(() => {
  temp = makeTempDb()
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date(`${DAY}T12:00:00+03:30`) })
})
afterEach(() => { temp.cleanup() })

function journal(planMore: Partial<Card> = {}) {
  const account = createAccount(temp.db, makeAccount({ name: 'SMB7-A' }))
  expect(listInstruments(temp.db, account.id).find((one) => one.symbol === 'XAUUSD')?.price_scale).toBe(100)
  const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: YESTERDAY, occurred_at: `${YESTERDAY}T18:00:00+03:30`, ...POSITION, plan_sources: SOURCES, ...planMore }), BY_OWNER)
  addPendingBreakout(temp.db, { card_id: plan.id, account_id: account.id, as_of: `${YESTERDAY}T18:00:00+03:30`, auto_analysis_card_id: null })
  fillBreakout(temp.db, plan.id, { ...NO_FIGURES, brk_level_scaled: 439_412, brk_level_source: 'PLAN_ENTRY' }, 100, `${YESTERDAY}T18:01:00+03:30`)
  stampBreakoutOutcome(temp.db, plan.id, { brk_outcome: 'FOLLOWED', brk_outcome_at: `${DAY}T10:32:00+03:30`, brk_mfe_r_hundredths: 210, brk_atr_at_stamp_scaled: null })

  const trade = createCard(temp.db, makeTradeCard(account.id, {
    day: DAY, occurred_at: `${DAY}T10:05:00+03:30`, from_plan_card_id: plan.id, entry_price_scaled: 439_652,
    mt5_ticket: 'DEAL:7001', mt5_position_ticket: 'POSITION:7001',
  }), BY_OWNER)
  fillExcursions(temp.db, [{ id: trade.id, ticket: 'DEAL:7001', facts: { mfe_price_scaled: 440_100, mae_price_scaled: 438_900, avg_exit_price_scaled: 440_000, excursion_timeframe: EXCURSION_TIMEFRAME } }], INSTANT, BY_OWNER)
  createCard(temp.db, makeResultCard(account.id, { day: DAY, occurred_at: `${DAY}T10:30:00+03:30`, settles_card_id: trade.id, profit_minor: 5_880, exit_why: 'FEAR' }), BY_OWNER)
  recordLevelMoves(temp.db, [{ id: testId('move'), account_id: account.id, position_ticket: 'POSITION:7001', broker_time: `${DAY}T09:50:00`, level: 'SL', price_scale: 100, to_scaled: 438_800, source: 'RECORDER', recorded_at: INSTANT }])
  return { account, plan, trade }
}

const suspectsOf = async (accountId: string): Promise<MistakeSuspect[]> =>
  ((await (await app.request(`/api/accounts/${accountId}/days/${DAY}`)).json()) as { mistake_suspects: MistakeSuspect[] }).mistake_suspects

describe('the day read’s mistake_suspects', () => {
  it('carries the chase, the widened stop and the early exit of a trade taken from yesterday’s plan', async () => {
    const { account, trade } = journal()
    expect(await suspectsOf(account.id)).toEqual([
      { card_id: trade.id, mistake: 'CHASED', evidence: { rule: 'CHASE', atr_multiple_hundredths: 160, k_hundredths: 50 } },
      { card_id: trade.id, mistake: 'MOVED_STOP', evidence: { rule: 'STOP_WIDENED', widened_steps: 1 } },
      { card_id: trade.id, mistake: 'EXITED_EARLY', evidence: { rule: 'EARLY_EXIT', aim: 'TARGET', aim_r_hundredths: 200 } },
    ])
  })

  /** PLAN-PARTS-2 (D-1244): the half comes from the trade's own order. Red-proof, this file alone: `order_part` never read. */
  it.each([['first', 1, ['CHASED', 'MOVED_STOP', 'EXITED_EARLY']], ['second', 2, ['CHASED', 'MOVED_STOP']]] as const)('holds the %s half of a two-target plan to its own target', async (_, part, mistakes) => {
    const { account, plan } = journal({ target2_price_scaled: 441_000, part1_lots_hundredths: 1 }) // 3.36R; the move made 2.10R
    const half = (id: string, n: 1 | 2, position: string | null) => {
      insertExecutorOrder(temp.db, {
        id, account_id: account.id, plan_card_id: plan.id, login: 96_440, status: 'FILLED', refusal: null, retcode: null, risk_minor: 471, expires_broker: `${DAY}T12:50:00`, order_ticket: null, position_ticket: position,
        cancel_id: null, cancel_reason: null, cancel_refusal: null, cancel_retcode: null, cancel_try: null, part: n, part_of: n === 2 ? 'half0001' : null, doubt: null, settled_by: null, settled_at: null, cancel_at: null, cancel_price: null,
        cancel_when: null, expiry_kind: null, ended_broker: null, ended_cause: null, expires_at: null, replaces: null, last_ack_n: 2, created_at: `${DAY}T06:00:00.000Z`, updated_at: `${DAY}T06:35:00.000Z`,
      })
    }
    half('half0001', 1, part === 1 ? 'POSITION:7001' : null)
    half('half0002', 2, part === 2 ? 'POSITION:7001' : null)
    expect((await suspectsOf(account.id)).map((one) => one.mistake)).toEqual(mistakes)
  })

  it('writes nothing: no change counted on the connection, every row as it was, across two reads', async () => {
    const { account } = journal()
    const changes = (): unknown => temp.db.prepare('SELECT total_changes() AS n').get()
    const rows = (): unknown => ['cards', 'card_revisions', 'breakout_snapshots', 'position_level_moves'].map((table) => temp.db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all())
    const before = { changes: changes(), rows: rows() }
    expect(await suspectsOf(account.id)).toHaveLength(3)
    expect(await suspectsOf(account.id)).toHaveLength(3)
    expect({ changes: changes(), rows: rows() }).toEqual(before)
  })
})

describe('firstValuesOfCards', () => {
  it('answers as firstValuesOf does card by card — a restore’s revision 0, or none, is absent — in one statement', () => {
    const account = createAccount(temp.db, makeAccount({ name: 'Revisions' }))
    const saved = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), BY_OWNER)
    const other = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION, entry_price_scaled: 439_500 }), BY_OWNER)
    const restored = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), AS_RECORDED)
    temp.db.prepare("INSERT INTO card_revisions (card_id, at, actor, changes, images_added, images_removed, seq) VALUES (?, '2026-11-03T09:00:00.000Z', 'restore', '[]', '[]', '[]', 0)").run(restored.id)
    const none = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', day: DAY, ...POSITION }), AS_RECORDED)

    const ids = [saved.id, other.id, restored.id, none.id]
    const prepare = temp.db.prepare.bind(temp.db)
    let statements = 0
    temp.db.prepare = (source: string) => { statements += 1; return prepare(source) }
    const batch = firstValuesOfCards(temp.db, ids)
    temp.db.prepare = prepare
    expect(statements).toBe(1)

    expect([...batch.keys()].sort()).toEqual([saved.id, other.id].sort())
    for (const id of ids) expect(batch.get(id) ?? null, id).toEqual(firstValuesOf(temp.db, id))
    expect(batch.get(other.id)?.values.get('entry_price_scaled')).toBe(439_500)
  })
})
