import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { StatsReportSchema, type StatsReport } from '../../shared/schemas/stats.ts'
import { exportAnalytics } from '../analytics/export.ts'
import { openDb } from '../db/connection.ts'
import { statsOf } from '../domain/stats/report.ts'
import { DAY, seedBlocksJournal, seedSimPair } from '../test-support/stats-blocks-journal.ts'
import { tablesFromExport } from '../test-support/stats-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { statsRoutes } from './stats-routes.ts'

/**
 * **STATS-1B's six blocks, on a real journal file** (D-905 … D-907): every figure of the route's report is what a parse
 * of the exported CSVs gives (UI_DESIGN_SYSTEM §9 P6), on a fixture where every block holds data; the hand-worked
 * figures are `stats-blocks-journal.ts`'s comment's; and «مکانیکی در برابر من» reads his SIM account and the player's
 * twin apart, from either side, leaving his own figures as they are.
 */
let temp: TempDb
let roots: string[]
const mkdir = (): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-stats1b-'))
  roots.push(root)
  return root
}
beforeEach(() => {
  temp = makeTempDb()
  roots = []
})
afterEach(() => {
  temp.cleanup()
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true })
})

const routes = () => statsRoutes({
  db: temp.db, dbFile: temp.dbFile, mediaRoot: mkdir(), exportRoot: null, newId: () => crypto.randomUUID(), pickFolder: () => Promise.resolve(null), today: () => DAY, dataRoot: mkdir(),
})
async function report(id: string, from: string, to: string): Promise<StatsReport> {
  const response = await routes().request(`/accounts/${id}?from=${from}&to=${to}`)
  expect(response.status, await response.clone().text()).toBe(200)
  return StatsReportSchema.parse(await response.json())
}
function fromExport(accountId: string, mode: 'WORK' | 'SIM', from: string, to: string): StatsReport {
  const reader = openDb(temp.dbFile, { readonly: true })
  try {
    const { folder } = exportAnalytics({ db: reader, exportRoot: mkdir(), accountId, from: null, to: null, today: DAY, tempName: 'blocks' })
    return statsOf(tablesFromExport(folder), { account: { account_id: accountId, mode, currency: 'USD' }, from, to })
  } finally {
    reader.close()
  }
}

describe('STATS-1B’s blocks, by the route', () => {
  it('are, figure for figure, what a parse of the exported CSVs gives — every block holding data', async () => {
    const { account } = seedBlocksJournal(temp.db)
    const r = await report(account.id, DAY, DAY)
    expect(r).toEqual(fromExport(account.id, 'WORK', DAY, DAY))
    expect([r.breakouts.cells.length > 0, r.process.BROKEN_LOST.amount.n, r.speed.plan_to_send.n, r.capture.n, r.skills.length]).toEqual([true, 2, 1, 1, 1])
  })

  it('give the fixture’s figures, each by hand', async () => {
    const { account, trades } = seedBlocksJournal(temp.db)
    const r = await report(account.id, DAY, DAY)
    expect([r.breakouts.stamped_n, r.breakouts.no_trigger_n]).toEqual([6, 1])
    // TIGHT holds P1, P2, P4 triggered — two followed; T1 + T2 recorded from them: +9.42 − 4.71
    expect(r.breakouts.cells.filter((cell) => cell.dimension === 'compression').map((cell) => [cell.key, cell.triggered_n, cell.followed_n, cell.follow_bp, cell.taken.n, cell.taken.sum.net_minor]))
      .toEqual([['TIGHT', 3, 2, 6667, 2, 471], ['MID', 1, 1, 10000, 0, 0], ['LOOSE', 1, 0, 0, 0, 0]])
    // BRK-1 links every plan to the 09:50 analysis (its 90-minute link): 600 · 660 · 720 · 780 · 840 · 900 s → (720 + 780) ÷ 2;
    // P1 at 10:00 (+03:30) is 06:30Z, its order at 06:35Z — 300 s
    expect(r.speed).toEqual({ analysis_to_plan: { median_s: 750, n: 6 }, plan_to_send: { median_s: 300, n: 1 } })
    expect(r.process.RIGHT_WON.trades.map((one) => one.card_id)).toEqual([trades.t1.id])
    expect(r.process.BROKEN_LOST.trades.map((one) => one.card_id)).toEqual([trades.t2.id, trades.t3.id])
    // IDEA: 3 of 5 triggered followed = 60; A 2 and C 2 triggered — too few for the grade's edge
    expect(r.skills[0]?.tiles[0]).toMatchObject({ skill: 'IDEA', n: 5, score: 60, lowest: false })
    expect(r.capture).toMatchObject({ n: 1, capture_n: 1 })
  })
})

describe('«مکانیکی در برابر من», by the route', () => {
  it('sets his trades beside the player’s on the days it placed a plan, from either side of the pair', async () => {
    const { mine, twin, days } = seedSimPair(temp.db)
    const his = await report(mine.id, days[0], days[1])
    expect(his.versus).toEqual({
      days_n: 1,
      mine: { n: 1, sum: { net_minor: 942, r_hundredths: 200, r_n: 1 }, per_trade: { net_minor: 942, r_hundredths: 200, r_n: 1 } },
      player: { n: 1, sum: { net_minor: 471, r_hundredths: 100, r_n: 1 }, per_trade: { net_minor: 471, r_hundredths: 100, r_n: 1 } },
    })
    const its = await report(twin.id, days[0], days[1])
    expect([its.actor, its.versus]).toEqual(['MECHANICAL', his.versus])
  })

  it('answers, with nothing to compare, while the player has placed no plan yet — never a refusal (data-integrity-reviewer, M1)', async () => {
    const { mine, twin, days } = seedSimPair(temp.db, { playerPlays: false })
    const nothing = { n: 0, sum: { net_minor: 0, r_hundredths: null, r_n: 0 }, per_trade: null }
    for (const id of [mine.id, twin.id]) expect((await report(id, days[0], days[1])).versus).toEqual({ days_n: 0, mine: id === mine.id ? expect.objectContaining({ n: 0 }) as unknown : nothing, player: nothing })
  })

  it('leaves his own figures as they are, and is null outside a pair', async () => {
    const { mine, days } = seedSimPair(temp.db)
    const { versus, ...his } = await report(mine.id, days[0], days[1])
    const { versus: alone, ...withoutPlayer } = fromExport(mine.id, 'SIM', days[0], days[1])
    expect(versus).not.toBeNull()
    expect(alone).toBeNull()
    expect(his).toEqual(withoutPlayer)
    expect(his.closed_n).toBe(2)
    const { account } = seedBlocksJournal(temp.db)
    expect((await report(account.id, DAY, DAY)).versus).toBeNull()
  })
})
