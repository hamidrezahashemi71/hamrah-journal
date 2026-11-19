import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { StatsReportSchema, type CsvAnswer, type StatsExportAnswer, type StatsReport } from '../../shared/schemas/stats.ts'
import { main } from '../analytics/export-cli.ts'
import { exportAnalytics } from '../analytics/export.ts'
import { openDb } from '../db/connection.ts'
import { currentBalance } from '../domain/balance.ts'
import { accountPerformance } from '../domain/performance.ts'
import { statsOf } from '../domain/stats/report.ts'
import type { FolderPicker } from '../export/pick-folder.ts'
import { createAccount } from '../repository/accounts.ts'
import { createCard, listBalanceAffectingCards } from '../repository/cards.ts'
import { createTag, setCardTags } from '../repository/tags.ts'
import { makeAccount, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { D1, D2, D3, seedStatsJournal, tablesFromExport } from '../test-support/stats-journal.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { statsRoutes } from './stats-routes.ts'

/**
 * **The statistics page's routes, on a real journal file** (STATS-1A, D-893 … D-899). Every expected figure is the
 * fixture comment's (`stats-journal.ts`), worked by hand — and then the whole report is held equal to the one a parse of
 * the exported CSVs gives (UI_DESIGN_SYSTEM §9 P6: every figure on the page reproducible from the views).
 */
let temp: TempDb
let roots: string[]
let picked: string | null
let accountId: string
const mkdir = (): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hamrah-stats-'))
  roots.push(root)
  return root
}
beforeEach(() => {
  temp = makeTempDb()
  roots = []
  picked = null
  accountId = seedStatsJournal(temp.db).account.id
  dataRoot = mkdir()
})
afterEach(() => {
  temp.cleanup()
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true })
})

const pick: FolderPicker = () => Promise.resolve(picked)
let dataRoot: string
const routes = (exportRoot: string | null = null) => statsRoutes({
  db: temp.db, dbFile: temp.dbFile, mediaRoot: mkdir(), exportRoot, newId: () => crypto.randomUUID(), pickFolder: pick, today: () => D3, dataRoot,
})
const post = (exportRoot: string | null, what: 'csv' | 'ai-export', id = accountId) =>
  routes(exportRoot).request(`/accounts/${id}/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: D1, to: D3 }) })
async function report(id = accountId): Promise<StatsReport> {
  const response = await routes().request(`/accounts/${id}?from=${D1}&to=${D3}`)
  expect(response.status).toBe(200)
  return StatsReportSchema.parse(await response.json())
}

describe('GET /accounts/:id — the report', () => {
  it('gives the fixture’s headline figures, each by hand', async () => {
    const r = await report()
    expect({ closed: r.closed_n, open: r.open_n, mode: r.mode, actor: r.actor }).toEqual({ closed: 6, open: 1, mode: 'WORK', actor: 'OWNER' })
    expect(r.execution).toMatchObject({ trades_n: 7, from_plan_n: 1, gated_n: 1, gate_rows_n: 1, mistakes_n: 1, mistakes_per_trade_hundredths: 14 })
    expect(r.equity.profit_factor).toEqual({ hundredths: 200, n: 6, gross_win_minor: 2355, gross_loss_minor: 1177 })
    expect(r.equity.max_drawdown).toEqual({ fall: { net_minor: -706, r_hundredths: -150, r_n: 4 }, n: 4, bp: 7, from_day: D1, to_day: D1 })
    expect(r.equity.losing_streak).toEqual({ n: 2, total: { net_minor: -706, r_hundredths: -150, r_n: 2 } })
    expect(r.equity.worst_day).toEqual({ day: D1, total: { net_minor: 236, r_hundredths: 50, r_n: 5 } })
    expect(r.equity.points).toEqual([
      { day: D1, balance_minor: 1_000_236, equity_low_minor: null, bound: false, peak_minor: 1_000_236, r31_floor_minor: 880_000, r30_floor_minor: 950_000 },
      { day: D2, balance_minor: 1_001_178, equity_low_minor: 999_824, bound: false, peak_minor: 1_001_178, r31_floor_minor: 880_000, r30_floor_minor: 950_224 },
      { day: D3, balance_minor: 1_051_178, equity_low_minor: null, bound: false, peak_minor: 1_051_178, r31_floor_minor: 880_000, r30_floor_minor: 951_119 },
    ])
    expect(r.missed).toEqual({ n: 2, target: 1, stop: 0, neither: 0, ambiguous: 0, unread: 1 })
    expect(r.mistakes.find((row) => row.tag === 'PRE_SPEND')?.amount).toMatchObject({ n: 1, sum: { net_minor: 471, r_hundredths: 100, r_n: 1 } })
    expect(r.works[0]).toEqual({ dimension: 'setup', key: null, amount: { n: 6, sum: { net_minor: 1178, r_hundredths: 250, r_n: 6 }, per_trade: { net_minor: 196, r_hundredths: 42, r_n: 6 } } })
    expect(r.small.map((cell) => [cell.dimension, cell.key])).toEqual([['entry_type', 'FIRST_TOUCH'], ['plan_age', '10_60'], ['after_peak', 'YES']])
  })

  it('gives STATS-1C’s group A by hand — expectancy, average win and loss, the one play (D-986)', async () => {
    const r = await report()
    // Σ net 9.42 − 4.71 + 4.71 − 4.71 − 2.35 + 9.42 = 11.78 ÷ 6 = 1.963 → 1.96; Σ R 2.50 ÷ 6 = 0.417 → 0.42; every trade has an R.
    expect(r.expectancy).toMatchObject({ n: 6, net_minor: 196, r_hundredths: 42, r_n: 6, r_unknown_n: 0 })
    expect(r.expectancy?.r_low_hundredths).toBeLessThan(42)
    expect(r.expectancy?.r_high_hundredths).toBeGreaterThan(42)
    // wins 23.55 · 5.00R over 3, losses −11.77 · −2.50R over 3: 23.55 ÷ 11.77 = 2.0008 → 2.00; 5.00 ÷ 2.50 = 2.00.
    expect(r.win_loss.payoff).toEqual({ net_hundredths: 200, r_hundredths: 200 })
    expect(r.win_loss.flat_n).toBe(0)
    // No trade of the fixture names a setup: one row, the never-tagged — the same trades in the same order as the whole.
    expect(r.plays).toEqual([{ play: null, n: 6, wins_n: 3, win_bp: 5000, expectancy: r.expectancy, total: { net_minor: 1178, r_hundredths: 250, r_n: 6 }, versions: [] }])
    expect(r.rolling).toEqual({ w20: [], w50: [] })
  })

  it('gives STATS-1C’s group B by hand — the caps, the win rate, the split, the days, the table (D-987)', async () => {
    const r = await report()
    // D2 alone has an exact lowest equity (9,998.24). Daily: its start 10,002.36 − 9,998.24 = 4.12 of 5 % = 500.12 →
    // 0.82 %. Total: 10,000.00 − 9,998.24 = 1.76 of 12 % = 1,200.00 → 0.146 %, floored to 0.14 %. D1 (no MAE) and D3 (open, a deposit) unmeasured.
    expect(r.caps.daily).toEqual({ state: 'measured', limit_bp: 500, day: D2, used_minor: 412, cap_minor: 50_012, used_bp: 82, bound: false, measured_n: 1, unmeasured_n: 2 })
    expect(r.caps.total).toEqual({ state: 'measured', limit_bp: 1200, day: D2, used_minor: 176, cap_minor: 120_000, used_bp: 14, bound: false, measured_n: 1, unmeasured_n: 2 })
    expect(r.win_rate).toEqual({ n: 6, wins_n: 3, bp: 5000 })
    expect(r.outcomes.parts.map((part) => [part.part, part.n])).toEqual([['win', 3], ['loss', 3], ['breakeven', 0], ['early_exit', 0], ['outside_plan', 0]])
    expect(r.daily).toEqual([
      { day: D1, total: { net_minor: 236, r_hundredths: 50, r_n: 5 }, cumulative: { net_minor: 236, r_hundredths: 50, r_n: 5 } },
      { day: D2, total: { net_minor: 942, r_hundredths: 200, r_n: 1 }, cumulative: { net_minor: 1178, r_hundredths: 250, r_n: 6 } },
      { day: D3, total: null, cumulative: { net_minor: 1178, r_hundredths: 250, r_n: 6 } },
    ])
    expect(r.trades.map((row) => [row.journal_day, row.figure.net_minor])).toEqual([[D2, 942], [D1, -235], [D1, -471], [D1, 471], [D1, -471], [D1, 942]])
  })

  it('is, figure for figure, what a parse of the exported CSVs gives', async () => {
    const reader = openDb(temp.dbFile, { readonly: true })
    try {
      const { folder } = exportAnalytics({ db: reader, exportRoot: mkdir(), accountId, from: null, to: null, today: D3, tempName: 'every-figure' })
      const fromFiles = statsOf(tablesFromExport(folder), { account: { account_id: accountId, mode: 'WORK', currency: 'USD' }, from: D1, to: D3 })
      expect(await report()).toEqual(fromFiles)
    } finally {
      reader.close()
    }
  })

  /**
   * **His tags through the CSV, to «Main»'s rows** (HOUG-1 item 8, D-1027): two tags on one trade — one holding a comma —
   * written one per line in a quoted cell, read back exactly. Red-proof, against this file alone: the tags joined by «، »
   * in `views.sql` (the comma's tag came back split).
   */
  it('carries his tags through the CSV — one per line, a comma inside one — to «Main» by tag', async () => {
    const plain = createTag(temp.db, accountId, crypto.randomUUID(), { name: 'خارج از سیگنال', colour: 'gold', emoji: null }, '2026-10-01T00:00:00Z')
    const comma = createTag(temp.db, accountId, crypto.randomUUID(), { name: 'لیمیت، M1, کانال', colour: 'teal', emoji: null }, '2026-10-01T00:00:00Z')
    const main = createCard(temp.db, makeTradeCard(accountId, { day: D2, occurred_at: `${D2}T11:00:00+03:30`, volume_lots_hundredths: 1, setup_id: 'NONE' }), { by: 'owner' })
    createCard(temp.db, makeResultCard(accountId, { day: D2, occurred_at: `${D2}T11:05:00+03:30`, settles_card_id: main.id, profit_minor: 471 }), { by: 'owner' })
    expect(setCardTags(temp.db, main.id, [plain.id, comma.id], '2026-10-21T08:00:00Z')).not.toBeNull()
    const reader = openDb(temp.dbFile, { readonly: true })
    try {
      const { folder } = exportAnalytics({ db: reader, exportRoot: mkdir(), accountId, from: null, to: null, today: D3, tempName: 'main-tags' })
      const fromFiles = statsOf(tablesFromExport(folder), { account: { account_id: accountId, mode: 'WORK', currency: 'USD' }, from: D1, to: D3 })
      const page = await report()
      expect(page.main_tags.map((row) => [row.tag, row.n])).toEqual([['خارج از سیگنال', 1], ['لیمیت، M1, کانال', 1]])
      expect(fromFiles.main_tags).toEqual(page.main_tags)
    } finally {
      reader.close()
    }
  })

  it('ends on the header’s own balance and its fall from the peak (currentBalance, accountPerformance — D-558)', async () => {
    const loss = createCard(temp.db, makeTradeCard(accountId, { day: D3, occurred_at: `${D3}T10:00:00+03:30`, volume_lots_hundredths: 1 }), { by: 'owner' })
    createCard(temp.db, makeResultCard(accountId, { day: D3, occurred_at: `${D3}T10:05:00+03:30`, settles_card_id: loss.id, loss_minor: 300 }), { by: 'owner' })
    const cards = listBalanceAffectingCards(temp.db, accountId)
    const last = (await report()).equity.points.at(-1)
    if (last === undefined) throw new Error('no point')
    expect(last.balance_minor).toBe(currentBalance(1_000_000, cards))
    expect(last.peak_minor - last.balance_minor).toBe(accountPerformance(1_000_000, cards, '2026-10-01').drawdown_minor)
    expect(last.peak_minor - last.balance_minor).toBe(300)
  })

  it('keeps a SIM account apart: its own report in SIM, none of its rows in his', async () => {
    const sim = createAccount(temp.db, makeAccount({ name: 'Practice', account_type: 'SIM' }))
    const trade = createCard(temp.db, makeTradeCard(sim.id, { day: D1, occurred_at: `${D1}T09:00:00+03:30`, volume_lots_hundredths: 1 }), { by: 'owner' })
    createCard(temp.db, makeResultCard(sim.id, { day: D1, occurred_at: `${D1}T09:05:00+03:30`, settles_card_id: trade.id, loss_minor: 1000 }), { by: 'owner' })
    expect(await report(sim.id)).toMatchObject({ mode: 'SIM', closed_n: 1, equity: { profit_factor: { gross_loss_minor: 1000 } } })
    expect((await report()).equity.profit_factor.gross_loss_minor).toBe(1177)
  })

  it('answers 404 for no such account and 400 for a range that runs backwards', async () => {
    expect((await routes().request(`/accounts/${crypto.randomUUID()}?from=${D1}&to=${D3}`)).status).toBe(404)
    expect((await routes().request(`/accounts/${accountId}?from=${D3}&to=${D1}`)).status).toBe(400)
  })
})

describe('POST /accounts/:id/csv — «ذخیرهٔ CSV»', () => {
  it('writes into the picked folder byte for byte what `pnpm export:analytics` writes for the same range', async () => {
    picked = mkdir()
    const answer = (await (await post(null, 'csv')).json()) as CsvAnswer
    expect(answer).toMatchObject({ ok: true, rows: { v_trades_enriched: 7 } })
    const cli = mkdir()
    expect(main(['--account', accountId, '--from', D1, '--to', D3], { dbFile: temp.dbFile, exportRoot: cli, today: () => D3, tempName: () => 'cli' })).toBe(0)
    const files = (root: string): Record<string, string> => Object.fromEntries(
      fs.readdirSync(root, { recursive: true }).map(String).filter((file) => fs.statSync(path.join(root, file)).isFile()).sort()
        .map((file) => [file, fs.readFileSync(path.join(root, file)).toString('base64')]))
    expect(Object.keys(files(picked))).toHaveLength(7) // the five views, the dictionary and the version line, in one folder
    expect(files(picked)).toEqual(files(cli))
  })

  it('writes nothing when no folder was picked, and says the exporter’s refusal when it refuses', async () => {
    expect(await (await post(null, 'csv')).json()).toEqual({ ok: false, picked: false })
    createAccount(temp.db, makeAccount({ name: 'Practice', account_type: 'SIM' }))
    picked = mkdir()
    expect(await (await post(null, 'csv')).json()).toMatchObject({ ok: false, picked: true, error: expect.stringContaining('never exported together') as string })
    expect(fs.readdirSync(picked)).toEqual([])
  })

  it('refuses a folder inside this journal’s own data folder, writing nothing there (data-integrity-reviewer, m3)', async () => {
    picked = path.join(dataRoot, 'exports-here')
    expect(await (await post(null, 'csv')).json()).toMatchObject({ ok: false, picked: true, error: expect.stringContaining('data folder, and an export is never written there') as string })
    expect(fs.readdirSync(dataRoot)).toEqual([])
  })
})

describe('POST /accounts/:id/ai-export — the weekly variant', () => {
  it('writes the range’s days and stats.md beside them, «اجرای پلن» first and no R without its money', async () => {
    const root = mkdir()
    const answer = (await (await post(root, 'ai-export')).json()) as StatsExportAnswer
    expect(answer).toMatchObject({ ok: true, skipped: [] })
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.written).toHaveLength(3)
    const markdown = fs.readFileSync(path.join(root, answer.stats, 'stats.md'), 'utf8')
    const headings = markdown.split('\n').filter((line) => line.startsWith('## '))
    expect(headings[0]).toBe('## Plan execution (اجرای پلن)')
    const withR = markdown.split('\n').filter((line) => /\d\.\d{2}R/.test(line))
    expect(withR.length).toBeGreaterThan(5)
    expect(withR.filter((line) => !/\d\.\d{2} USD/.test(line))).toEqual([])
  })
})
