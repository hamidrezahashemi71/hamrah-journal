import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { StatsReportSchema, type StatsReport } from '../../shared/schemas/stats.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { exportAnalytics } from '../analytics/export.ts'
import { openDb } from '../db/connection.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { typeRisk } from '../repository/card-risk-typed.ts'
import { createCard } from '../repository/cards.ts'
import { makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { D1, D2, D3, seedStatsJournal, tablesFromExport } from '../test-support/stats-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { statsRoutes } from './stats-routes.ts'

/**
 * **A typed risk changes no figure a recorded stop gives** (PLAYS-1C, D-1003; scope-warden's checkpoint, his PLAY-1A Q1:
 * "never mixed in"). On the statistics' own journal (`stats-journal.ts`) with one more closed trade on D2 that never had
 * a stop (−6.00, R unknown): his risk typed for it leaves every key of the report but `typed_later` as it was — the
 * expectancy, the per-play rows, the rolling windows, the daily R, the trade table — and every dataset cell but the
 * three that carry it (`risk_typed`, `r_basis`, `r_typed`): `r`, `risk_at_entry`, `v_days.r_sum` and `r_n` untouched.
 * `typed_later` is its own line: n 1, −6.00 · −1.20R. And once a stop is recorded for that trade, it leaves the line.
 *
 * Red-proofs, each against this file alone: `typed_later` folded into `expectancy` (the typed figures handed to
 * `expectancyOf` beside the recorded ones); `r_typed` read as the row's `r_hundredths` in `rows.ts`.
 */
let temp: TempDb
let roots: string[]
let accountId: string
let noStop: string
const mkdir = (): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-plays1c-apart-'))
  roots.push(root)
  return root
}
beforeEach(() => {
  temp = makeTempDb()
  roots = []
  accountId = seedStatsJournal(temp.db).account.id
  const trade = createCard(temp.db, makeTradeCard(accountId, { day: D2, occurred_at: `${D2}T11:00:00+03:30`, volume_lots_hundredths: 1, stop_price_scaled: null, target_price_scaled: null }), BY_OWNER)
  createCard(temp.db, makeResultCard(accountId, { day: D2, occurred_at: `${D2}T11:20:00+03:30`, settles_card_id: trade.id, loss_minor: 600 }), BY_OWNER)
  noStop = trade.id
})
afterEach(() => {
  temp.cleanup()
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true })
})

const routes = () => statsRoutes({
  db: temp.db, dbFile: temp.dbFile, mediaRoot: mkdir(), exportRoot: null, newId: () => crypto.randomUUID(), pickFolder: () => Promise.resolve(null), today: () => D3, dataRoot: mkdir(),
})
async function report(): Promise<StatsReport> {
  const response = await routes().request(`/accounts/${accountId}?from=${D1}&to=${D3}`)
  expect(response.status, await response.clone().text()).toBe(200)
  return StatsReportSchema.parse(await response.json())
}
function datasets() {
  const reader = openDb(temp.dbFile, { readonly: true })
  try {
    const { folder } = exportAnalytics({ db: reader, exportRoot: mkdir(), accountId, from: null, to: null, today: D3, tempName: 'apart' })
    return tablesFromExport(folder)
  } finally {
    reader.close()
  }
}
const CARRIERS = ['risk_typed', 'r_basis', 'r_typed']
const withoutCarriers = (tables: ReturnType<typeof datasets>) => tables.map((table) => {
  const kept = table.header.map((name, index) => (CARRIERS.includes(name) ? -1 : index)).filter((index) => index >= 0)
  return { view: table.view, header: kept.map((index) => table.header[index]), rows: table.rows.map((row) => kept.map((index) => row[index])) }
})

describe('a risk typed afterwards, kept apart from every recorded-stop figure', () => {
  it('changes no key of the report but its own line, and no dataset cell but the three that carry it', async () => {
    const [before, tablesBefore] = [await report(), datasets()]
    expect(before.typed_later).toBeNull()
    expect(before.expectancy?.r_unknown_n).toBe(1) // the no-stop trade: in n and the money, never in the R

    typeRisk(temp.db, { accountId, cardId: noStop, riskMinor: 500, at: nowIsoWithOffset(new Date('2026-10-22T15:00:00Z')), written: BY_OWNER })
    const [after, tablesAfter] = [await report(), datasets()]

    const { typed_later: typedBefore, ...restBefore } = before
    const { typed_later: typedAfter, ...restAfter } = after
    expect(restAfter).toEqual(restBefore)
    expect(withoutCarriers(tablesAfter)).toEqual(withoutCarriers(tablesBefore))
    expect(typedBefore).toBeNull()
    expect(typedAfter).toEqual({ n: 1, net_minor: -600, r_hundredths: -120, r_n: 1, r_unknown_n: 0, r_low_hundredths: null, r_high_hundredths: null })
  })

  it('leaves the line once a stop is recorded for that trade — the recorded R is then the trade’s, in the expectancy', async () => {
    typeRisk(temp.db, { accountId, cardId: noStop, riskMinor: 500, at: nowIsoWithOffset(new Date('2026-10-22T15:00:00Z')), written: BY_OWNER })
    temp.db.prepare("UPDATE cards SET stop_price_scaled = 438941, stop_source = 'RECORDER', stop_set_broker_time = '2026-10-21T10:00:40' WHERE id = ?").run(noStop)
    const after = await report()
    expect(after.typed_later).toBeNull()
    expect(after.expectancy?.r_unknown_n).toBe(0)
  })
})
