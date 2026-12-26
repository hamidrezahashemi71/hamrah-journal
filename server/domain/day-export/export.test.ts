import path from 'node:path'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'

import { describe, expect, it } from 'vitest'

import { CARD_KINDS, getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { CardRevision } from '../../../shared/schemas/card-revision.ts'
import { StoredDayFactsSchema, type DayReview, type DayReviewSnapshot } from '../../../shared/schemas/day-review.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { DEFAULT_EXPORT_ROOT, resolveExportRoot } from '../../db/paths.ts'
import { INSTANT, makeCard, makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../../test-support/fixtures.ts'
import { dayFacts } from '../day-review/facts.ts'
import type { DayReviewInput } from '../day-review/input.ts'
import { BOM, CSV_COLUMNS, tradesCsv, type CsvTrade } from './csv.ts'
import { dayMarkdown, type DayExport } from './markdown.ts'
import { aliasOf, daysBetween, folderOf, maskLogin, nameWithoutLogin } from './names.ts'
import { withoutV9 } from '../../test-support/older-facts.ts'

const ACCOUNT = testId('account')
const DAY = '2026-10-12'
/** day.md's line ending, as a code point: a backslash escape does not survive every tool that writes this file. */
const EOL = String.fromCharCode(10)
const SETUP: Setup = { id: 'SP2L@1.0', name: 'SP2L', version: '1.0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, retired_at: null, created_at: INSTANT, updated_at: INSTANT, checklist: [] }
const GOLD = { account_id: ACCOUNT, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

const input = (over: Partial<DayReviewInput>): DayReviewInput => ({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [SETUP], instruments: [GOLD] as unknown as DayReviewInput['instruments'], aiSources: [], alerts: [], lock: null,
  settings: { allowed_from_minute: null, allowed_to_minute: null }, contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null, ...over,
})

describe('the names an export is filed by', () => {
  it('shows an account number by its last four digits only', () => {
    expect(maskLogin(96_938)).toBe('…6938')
    expect(maskLogin(53_196_379)).toBe('…6379')
    expect(maskLogin(null)).toBeNull()
  })

  it('makes one safe folder name of an account’s name — Farsi kept, separators and dots gone', () => {
    expect(aliasOf('FeneFX')).toBe('FeneFX')
    expect(aliasOf('Alpari-MT5-Demo 53080421')).toBe('Alpari-MT5-Demo-53080421')
    expect(aliasOf('حساب اصلی')).toBe('حساب-اصلی')
    expect(aliasOf('..\\..\\Windows/system32')).toBe('Windows-system32')
    expect(aliasOf('../..')).toBe('account')
    expect(aliasOf('CON')).toBe('account')
  })

  it('masks the account’s own number inside its name, and gives a shared folder name the start of the account’s id', () => {
    const fene = { id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'FeneFX-96938', mt5_account_number: 96_938 }
    const demo = { id: 'bbbbbbbb-0000-4000-8000-000000000002', name: 'Alpari Demo', mt5_account_number: null }
    const twin = { id: 'cccccccc-0000-4000-8000-000000000003', name: 'alpari-demo', mt5_account_number: null }
    expect(nameWithoutLogin('FeneFX-96938', 96_938)).toBe('FeneFX-6938')
    expect(nameWithoutLogin('FeneFX', 96_938)).toBe('FeneFX')
    expect(folderOf(fene, [fene, demo, twin])).toBe('FeneFX-6938')
    // Punctuation folds and Windows folds case: the two are one folder, so each takes its own id.
    expect(folderOf(demo, [fene, demo, twin])).toBe('Alpari-Demo-bbbbbbbb')
    expect(folderOf(twin, [fene, demo, twin])).toBe('alpari-demo-cccccccc')
    expect(folderOf(demo, [fene, demo])).toBe('Alpari-Demo')
  })

  it('lists a range day by day, across a month’s end, and refuses a backwards or year-long slip', () => {
    expect(daysBetween('2026-10-12', '2026-10-12')).toEqual(['2026-10-12'])
    expect(daysBetween('2026-10-30', '2026-11-02')).toEqual(['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02'])
    expect(daysBetween('2026-10-13', '2026-10-12')).toBeNull()
    expect(daysBetween('2025-01-01', '2026-10-12')).toBeNull()
  })
})

/**
 * **A journal that is not his can never export into his real folder.** Every test, e2e shard and scratch copy runs with
 * `HAMRAH_DATA_ROOT` set, and then the export root is inside that data root — reaching `journal-exports` takes the
 * real journal, or naming the folder on purpose.
 */
describe('where an export is written', () => {
  it('is the real folder only for the journal at the default data root', () => {
    expect(resolveExportRoot({})).toBe(DEFAULT_EXPORT_ROOT)
    expect(path.basename(DEFAULT_EXPORT_ROOT)).toBe('journal-exports')
    expect(resolveExportRoot({ HAMRAH_DATA_ROOT: '  ' })).toBe(DEFAULT_EXPORT_ROOT)
  })

  it('is inside the data root for any journal that names its own', () => {
    const scratch = path.resolve('data-e2e/s1')
    expect(resolveExportRoot({ HAMRAH_DATA_ROOT: scratch })).toBe(path.join(scratch, 'exports'))
  })

  it('is the folder he names — for his own journal only: a run with its own data root ignores it', () => {
    const named = path.resolve('somewhere/else')
    const scratch = path.resolve('data-e2e/s1')
    expect(resolveExportRoot({ HAMRAH_EXPORT_ROOT: named })).toBe(named)
    expect(resolveExportRoot({ HAMRAH_EXPORT_ROOT: named, HAMRAH_DATA_ROOT: scratch })).toBe(path.join(scratch, 'exports'))
  })
})

describe('trades.csv', () => {
  const closed = makeTradeCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T10:05:00+03:30`, setup_id: 'SP2L@1.0', plan_adherence: 'PARTLY', mistake_tags: ['CHASED', 'MOVED_STOP'], avg_exit_price_scaled: 438_941 })
  const open = makeTradeCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T11:00:00+03:30`, stop_price_scaled: null, target_price_scaled: null })
  const result = makeResultCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T10:40:00+03:30`, settles_card_id: closed.id, loss_minor: 942 })
  const facts = dayFacts(input({ cards: [closed, open], settling: [result] }))
  const rows: CsvTrade[] = [
    { fact: facts.trades.rows[0] as CsvTrade['fact'], card: closed, priceScale: 100, closedAt: result.occurred_at, tags: [], revisions: 0, stamps: null, entryType: null, results: [], namedAfterClose: false, planParts: null, orderPart: null },
    { fact: facts.trades.rows[1] as CsvTrade['fact'], card: open, priceScale: 100, closedAt: null, tags: [], revisions: 0, stamps: null, entryType: null, results: [], namedAfterClose: false, planParts: null, orderPart: null },
  ]
  const csv = tradesCsv(rows, 'USD', [SETUP])
  const lines = csv.slice(BOM.length).trimEnd().split('\r\n')
  /** One cell of a row, found by its column's name — so a column appended after it moves nothing here. */
  const cellOf = (row: string | undefined, column: (typeof CSV_COLUMNS)[number]): string | undefined => row?.split(',')[CSV_COLUMNS.indexOf(column)]

  it('starts with a BOM, has one header and one row per position, and ends each row with CRLF', () => {
    expect(csv.startsWith('﻿')).toBe(true)
    expect(lines[0]).toBe(CSV_COLUMNS.join(','))
    expect(lines).toHaveLength(3)
    expect(csv.endsWith('\r\n')).toBe(true)
  })

  it('writes a closed position’s figures at their own scales, in Latin digits', () => {
    expect(lines[1]).toBe(
      `${DAY}T10:05:00+03:30,${DAY}T10:40:00+03:30,XAUUSD,LONG,0.02,4394.12,4389.41,4403.54,4389.41,closed,-9.42,USD,-1.00,,,,SP2L v1.0,N,N,PARTLY,CHASED MOVED_STOP,,,,,,,N,0,,,,,,,,,,,WORK,,N,N,,,`, // then SIM-1's mode (D-738), SIM-2b's slippage — empty in WORK (D-749) — DAY-PIN-1's tack (D-1118), and whose play was named after the close (D-1187), and PLAN-PARTS-2's three (D-1243)
    )
    expect(/[٠-٩۰-۹]/.test(csv)).toBe(false)
  })

  it('leaves a figure that does not exist empty — an open trade has no net and no R, never a zero', () => {
    expect(lines[2]).toBe(`${DAY}T11:00:00+03:30,,XAUUSD,LONG,0.02,4394.12,,,,open,,USD,,,,,,,N,,,,,,,,,N,0,,,,,,,,,,,WORK,,N,,,,`) // the play's cell empty: it names no play (D-1187); then PLAN-PARTS-2's three (D-1243)
  })

  /** STOP-HIST-1 (D-572): each move at the broker's clock, a removal `none`, a move only the close knows of `?`. */
  it('lists a position’s stop and target moves in the last two columns, in time order', () => {
    const moved = makeTradeCard(ACCOUNT, { day: DAY, mt5_position_ticket: 'POSITION:7', close_stop_scaled: 439_412 })
    const levelMoves = { 'POSITION:7': [
      { level: 'SL' as const, broker_time: `${DAY}T12:31:00`, price_scale: 100, to_scaled: 439_100 },
      { level: 'TP' as const, broker_time: `${DAY}T12:40:00`, price_scale: 100, to_scaled: null },
    ] }
    const fact = dayFacts(input({ cards: [moved], levelMoves })).trades.rows[0] as CsvTrade['fact']
    const row = tradesCsv([{ fact, card: moved, priceScale: 100, closedAt: null, tags: [], revisions: 0, stamps: null, entryType: null, results: [], namedAfterClose: false, planParts: null, orderPart: null }], 'USD', []).trimEnd().split(EOL)[1]?.trimEnd() ?? ''
    expect([cellOf(row, 'sl_moves'), cellOf(row, 'tp_moves')]).toEqual(['4391.00@12:31:00;4394.12@?', 'none@12:40:00'])
  })

  /** FIELD-1D (D-597): his own tags, joined by «، » in his order with their emoji, and ★ — appended after the moves. */
  it('carries a position’s tags and its star in the last two columns', () => {
    const starred = { ...rows[0] as CsvTrade, card: { ...closed, starred: 1 as const }, tags: ['📰 news', 'A+'] }
    const row = tradesCsv([starred], 'USD', [SETUP]).trimEnd().split(EOL)[1]?.trimEnd() ?? ''
    expect([cellOf(row, 'tags'), cellOf(row, 'starred')]).toEqual(['📰 news، A+', 'Y'])
    expect(CSV_COLUMNS.slice(26, 28)).toEqual(['tags', 'starred'])
    // A tag he named like a formula is written as text, as every cell is.
    const formula = tradesCsv([{ ...starred, tags: ['=1+1'] }], 'USD', [SETUP])
    expect(formula).toContain(",'=1+1,Y")
  })

  it('never writes a cell Excel would run as a formula — and leaves a negative figure as it is', () => {
    const formula: Setup = { ...SETUP, id: 'EVIL@1.0', name: '=1+1' }
    const named = tradesCsv([{ ...rows[0] as CsvTrade, fact: { ...(rows[0] as CsvTrade).fact, setup_id: 'EVIL@1.0' } }], 'USD', [formula])
    expect(named).toContain(",'=1+1 v1.0,")
    expect(named).toContain(',-9.42,USD,-1.00,')
  })

  it('quotes a cell that holds a comma or a quote', () => {
    const named = tradesCsv([{ ...rows[0] as CsvTrade, fact: { ...(rows[0] as CsvTrade).fact, analysis_source: { how: 'ai', source_id: null, name: 'Claude, "Opus"' } } }], 'USD', [SETUP])
    expect(named).toContain('"AI: Claude, ""Opus"""')
  })

  /** FIELD-1E (D-607): how many saves changed the trade's card after its creation — the last column, appended after ★. */
  it('counts a position’s edits beyond its creation in the last column', () => {
    const edited = { ...rows[0] as CsvTrade, revisions: 3 }
    const row = tradesCsv([edited], 'USD', [SETUP]).trimEnd().split(EOL)[1]?.trimEnd() ?? ''
    expect(cellOf(row, 'revisions')).toBe('3')
    expect(CSV_COLUMNS[28]).toBe('revisions')
    expect(cellOf(lines[1], 'revisions')).toBe('0')
  })

  /** GREEN-1 (D-659): his review scripts read the columns by place — the 29 before keep theirs; the seven come after. */
  it('keeps every column it had in its place, and appends the seven entry stamps in order', () => {
    expect(CSV_COLUMNS.slice(0, 29)).toEqual([
      'opened_at', 'closed_at', 'symbol', 'side', 'lots', 'entry', 'stop', 'target', 'avg_exit', 'state', 'net', 'currency', 'r', 'mfe_r', 'mae_r',
      'exit_efficiency_pct', 'setup', 'setup_from_leg_1', 'from_plan', 'followed_plan', 'mistakes', 'analysis_source', 'pyramid', 'leg',
      'sl_moves', 'tp_moves', 'tags', 'starred', 'revisions',
    ])
    expect(CSV_COLUMNS.slice(29, 36)).toEqual(['plan_age_min', 'since_last_loss_min', 'trade_no', 'streak_before', 'session', 'minutes_to_ny_open', 'entry_mood'])
  })

  it('writes every stamp of a trade, and the absent ones empty — never a zero', () => {
    const stamps = {
      has_plan: false, plan_age_min: null, since_last_loss_min: 5, trade_no: 2, streak_before: ['L', 'W'] as const,
      session: 'london' as const, minutes_to_ny_open: 69, entry_mood: 'GREEDY' as const, entry_source: 'PLAN_EXECUTOR' as const, alive_tomorrow: null, setup_outside: false,
    }
    const row = tradesCsv([{ ...rows[0] as CsvTrade, stamps }], 'USD', [SETUP]).trimEnd().split(EOL)[1]?.trimEnd() ?? ''
    expect(row.split(',').slice(29, 36)).toEqual(['', '5', '2', 'L W', 'london', '69', 'GREEDY'])
    expect(lines[1]?.split(',').slice(29, 36)).toEqual(['', '', '', '', '', '', ''])
  })
})

describe('trades.csv — GREEN-3 (D-688)', () => {
  const plan = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, entry_type: 'SP2L_E2' })
  const trade = makeTradeCard(ACCOUNT, { day: DAY, from_plan_card_id: plan.id })
  const fact = dayFacts(input({ cards: [trade], linkedPlans: [plan] })).trades.rows[0] as CsvTrade['fact']
  const rowWith = (entryType: CsvTrade['entryType'], results: CsvTrade['results']): string =>
    tradesCsv([{ fact, card: trade, priceScale: 100, closedAt: null, tags: [], revisions: 0, stamps: null, entryType, results, namedAfterClose: false, planParts: null, orderPart: null }], 'USD', []).trimEnd().split(EOL)[1]?.trimEnd() ?? ''
  const cellOf = (row: string, column: (typeof CSV_COLUMNS)[number]): string | undefined => row.split(',')[CSV_COLUMNS.indexOf(column)]

  it('appends its plan’s entry type and why each of its results closed — his reason over MetaTrader’s', () => {
    const row = rowWith('SP2L_E2', [{ exit_why: 'BE_STOP', exit_reason: 'STOP' }, { exit_why: null, exit_reason: 'TARGET' }, { exit_why: null, exit_reason: null }])
    expect([cellOf(row, 'entry_type'), cellOf(row, 'exit_reason')]).toEqual(['SP2L_E2', 'BE_STOP TARGET'])
    expect(CSV_COLUMNS.slice(-10)).toEqual(['entry_type', 'exit_reason', 'entry_source', 'mode', 'slippage_points', 'tacked', 'setup_named_after_close', 'plan_target2', 'plan_part1_lots', 'order_part']) // EXEC-1's one column, then SIM-1's, SIM-2b's, DAY-PIN-1's, SETUP-BULK-1's, PLAN-PARTS-2's three
  })

  it('appends where the entry came from — EXEC-1 (D-710) — and leaves it empty when not known', () => {
    expect(CSV_COLUMNS.at(-8)).toBe('entry_source')
  })

  it('appends the journal it was written in — SIM-1 (SIM-D3, D-738): WORK for his, SIM for the simulator’s', () => {
    expect(CSV_COLUMNS.at(-7)).toBe('mode')
    const csvOf = (mode?: 'WORK' | 'SIM'): string => tradesCsv([{ fact, card: trade, priceScale: 100, closedAt: null, tags: [], revisions: 0, stamps: null, entryType: null, results: [], namedAfterClose: false, planParts: null, orderPart: null }], 'USD', [], mode)
    const modeCell = (csv: string): string | undefined => csv.split(EOL)[1]?.split(',').at(-7)
    expect(modeCell(csvOf())).toBe('WORK')
    expect(modeCell(csvOf('SIM'))).toBe('SIM')
    expect(csvOf().split(EOL)[1]?.split(',')).toHaveLength(CSV_COLUMNS.length)
  })

  it('appends the simulator’s slippage — SIM-2b (SIM-F6, D-749): its points in SIM, 0 said as 0; empty in his journal', () => {
    expect(CSV_COLUMNS.at(-6)).toBe('slippage_points')
    const csvOf = (slippage: number | null): string => tradesCsv([{ fact, card: trade, priceScale: 100, closedAt: null, tags: [], revisions: 0, stamps: null, entryType: null, results: [], namedAfterClose: false, planParts: null, orderPart: null }], 'USD', [], slippage === null ? 'WORK' : 'SIM', slippage)
    const slippageCell = (csv: string): string | undefined => csv.split(EOL)[1]?.trimEnd().split(',').at(-6)
    expect(slippageCell(csvOf(null))).toBe('')
    expect(slippageCell(csvOf(0))).toBe('0')
    expect(slippageCell(csvOf(3))).toBe('3')
  })

  it('appends whether the trade’s card is tacked to the top of its day — DAY-PIN-1 (D-1118), every column before it where it was (C6)', () => {
    expect([CSV_COLUMNS.at(-5), CSV_COLUMNS.indexOf('tacked')]).toEqual(['tacked', CSV_COLUMNS.indexOf('slippage_points') + 1])
    const tackCell = (place: 1 | 2 | null): string | undefined =>
      tradesCsv([{ fact, card: { ...trade, day_tack: place }, priceScale: 100, closedAt: null, tags: [], revisions: 0, stamps: null, entryType: null, results: [], namedAfterClose: false, planParts: null, orderPart: null }], 'USD', []).split(EOL)[1]?.trimEnd().split(',').at(-5)
    expect([tackCell(null), tackCell(1), tackCell(2)]).toEqual(['N', 'Y', 'Y'])
  })

  /** SETUP-BULK-1 (D-1187): a play put on after the close is not one chosen before the trade; with no play, nothing to say. */
  it('appends whether the play was named after the close, after the tack — and leaves it empty for a trade with no play', () => {
    expect([CSV_COLUMNS.at(-4), CSV_COLUMNS.indexOf('setup_named_after_close')]).toEqual(['setup_named_after_close', CSV_COLUMNS.indexOf('tacked') + 1])
    const lastCell = (setupId: string | null, namedAfterClose: boolean): string | undefined =>
      tradesCsv([{ fact: { ...fact, setup_id: setupId }, card: trade, priceScale: 100, closedAt: null, tags: [], revisions: 0, stamps: null, entryType: null, results: [], namedAfterClose, planParts: null, orderPart: null }], 'USD', [SETUP]).split(EOL)[1]?.trimEnd().split(',').at(-4)
    expect([lastCell(SETUP.id, true), lastCell(SETUP.id, false), lastCell(null, false)]).toEqual(['Y', 'N', ''])
  })

  /** PLAN-PARTS-2 (D-1243): the last three. A one-target plan's trade leaves all of them empty. */
  it('appends its plan’s second target, its first half’s lots, and which half its order was, last', () => {
    const partCells = (planParts: CsvTrade['planParts'], orderPart: CsvTrade['orderPart']): string[] | undefined =>
      tradesCsv([{ fact, card: trade, priceScale: 100, closedAt: null, tags: [], revisions: 0, stamps: null, entryType: null, results: [], namedAfterClose: false, planParts, orderPart }], 'USD', []).split(EOL)[1]?.trimEnd().split(',').slice(-3)
    expect(partCells({ target2_price_scaled: 418_000, part1_lots_hundredths: 9 }, 2)).toEqual(['4180.00', '0.09', '2'])
    expect(partCells({ target2_price_scaled: null, part1_lots_hundredths: null }, null)).toEqual(['', '', ''])
    expect(partCells(null, null)).toEqual(['', '', ''])
  })

  it('leaves both empty for a trade with no plan and no result', () => {
    const row = rowWith(null, [])
    expect([cellOf(row, 'entry_type'), cellOf(row, 'exit_reason')]).toEqual(['', ''])
  })
})

describe('day.md', () => {
  const plan = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, occurred_at: `${DAY}T09:50:00+03:30`, body: 'پلن خرید از کف آسیا', scenario_label: 'breakout' })
  const trade = makeTradeCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T10:05:00+03:30`, from_plan_card_id: plan.id, entry_price_scaled: 439_480, body: 'ورود با شکست' })
  const result = makeResultCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T10:40:00+03:30`, settles_card_id: trade.id, loss_minor: 942, exit_price_scaled: 438_941, exit_price_scale: 100, exit_reason: 'STOP', body: '' })
  const note = makeCard(ACCOUNT, { kind: 'NOTE', day: DAY, occurred_at: `${DAY}T11:00:00+03:30`, timeframe: null, body: 'خسته بودم.' })
  const cards: Card[] = [plan, trade, result, note]
  const facts = dayFacts(input({ cards, settling: [result], recorded: [trade], recordedSettling: [result], linkedPlans: [plan] }))
  const review: DayReview = { id: testId('review'), account_id: ACCOUNT, day: DAY, best: 'منتظر ستاپ ماندم', mistake: '', tomorrow: 'فقط SP2L', discipline: 4, tomorrow_seen_at: null, created_at: INSTANT, updated_at: INSTANT, best_from_draft: 0, mistake_from_draft: 0, tomorrow_from_draft: 0 }
  const snapshot: DayReviewSnapshot = { id: testId('snapshot'), review_id: review.id, taken_at: '2026-10-13T09:30:00+03:30', app_commit: 'a'.repeat(40), journal_minor: 10_094_867, mt5_minor: 10_094_867, facts }
  const base: DayExport = {
    day: DAY, accountName: 'FeneFX', maskedLogin: maskLogin(96_938), currency: 'USD', cards, plans: [plan], images: { [trade.id]: ['chart-1.png'] },
    priceScaleOf: (symbol) => (symbol === 'XAUUSD' ? 100 : null), setups: [SETUP], namedAfterClose: new Set(), contexts: [], moods: [], news: { state: 'unknown' }, moves: {}, tags: {}, revisions: {}, liveEvents: {}, stamps: {}, localTime: (at) => `L${at.slice(0, 16)}`, dayEnd: null, missedIds: new Set(), review, snapshot, changedAfterReview: false, thread: [], conditions: [],
  }
  const text = dayMarkdown(base)

  /** SIG-A engine (D-860): the review can tell a plan invalidated before its exit from one that held. */
  it('writes each rule that fired under its plan, on the broker\'s clock, with its bar, level and price — and nothing for a plan that held', () => {
    const fired = Date.UTC(2026, 9, 12, 12, 15) / 1000 // the broker's 12:15 on DAY
    const event = {
      id: testId('event'), account_id: ACCOUNT, card_id: plan.id, symbol: 'XAUUSD', side: 'LONG' as const, condition: 'INVALIDATION' as const, invalidation_kind: 'M5_CLOSE_BEYOND' as const,
      fired_time: fired, bar_time: fired - 300, level_scaled: 415_100, price_scaled: 415_000, price_scale: 100, broker_offset_minutes: 180, broker_day: DAY, detected_at: INSTANT, cancel_when: null,
    }
    const exit = { ...event, id: testId('exit'), condition: 'EXIT_BY_TIME' as const, invalidation_kind: null, bar_time: null, level_scaled: null, price_scaled: null, fired_time: fired + 3600 }
    // PLAN-CANCEL-1A (0079): a structural cancel touched — its side in words, never «exit time» by default.
    const touch = { ...event, id: testId('touch'), condition: 'STRUCTURAL_CANCEL' as const, invalidation_kind: null, fired_time: fired + 60, bar_time: fired, level_scaled: 414_500, price_scaled: 414_490, cancel_when: 'LE' as const }
    const written = dayMarkdown({ ...base, conditions: [event, exit, touch] })
    const planSection = written.slice(written.indexOf('#plan'), written.indexOf('#trade'))
    expect(planSection).toContain('- Rule fired (broker time): invalidation — the 12:10 M5 bar closed below 4151.00, at 4150.00; 12:15\n')
    expect(planSection).toContain('- Rule fired (broker time): exit time reached; 13:15\n')
    expect(planSection).toContain('- Rule fired (broker time): structural cancel — the 12:15 M1 bar touched 4145.00 (at or below), at 4144.90; 12:16\n')
    expect(text).not.toContain('Rule fired')
  })

  /** GREEN-3 (D-688): the entry type on the plan and on its trade, his exit reason beside MetaTrader's, the day's end and missed setups. */
  it('writes the entry type, his exit reason, the day’s end and its missed setups — and says so when there are none', () => {
    const typedPlan = { ...plan, entry_type: 'FIRST_TOUCH' as const }
    const missed = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, occurred_at: `${DAY}T10:33:00+03:30`, symbol: 'XAUUSD', direction: 'SHORT', missed_at: `${DAY}T07:05:00.000Z`, hypo_outcome: 'AMBIGUOUS', hypo_at: `${DAY}T07:20:00.000Z` })
    const feared = { ...result, exit_why: 'FEAR' as const }
    const written = dayMarkdown({
      ...base, cards: [typedPlan, trade, feared, missed], plans: [typedPlan], missedIds: new Set([missed.id]),
      dayEnd: { id: testId('end'), account_id: ACCOUNT, broker_day: DAY, ended_at: `${DAY}T08:00:00.000Z`, ended_by: 'TWO_TRADES', end_note: 'دو اجرای تمیز' },
    })
    expect(written).toContain('- Entry type: FIRST_TOUCH\n')
    expect(written).toContain("- Entry type (its plan's): FIRST_TOUCH\n")
    expect(written).toContain('- Exit reason (his): FEAR — MetaTrader said STOP\n')
    expect(written).toContain(`## Day end\n\nEnded by him at L${DAY}T08:00 — TWO_TRADES — his line: دو اجرای تمیز.\n`)
    expect(written).toContain('Plans he marked «از دست رفت» (n=1):\n\n- 10:33 XAUUSD SHORT: unknown — one bar held both levels\n')
    expect(text).toContain('Not ended: he did not press «پایان روز» on this day.')
    expect(text).toContain('## Missed setups\n\nNone marked.\n')
  })

  it('writes v9’s frozen lines, and none for an older snapshot', () => {
    expect(text).toContain('- Missed setups: n=0 — target 0, stop 0, neither 0, unknown 0, not read 0.\n')
    expect(text).toContain('- Exits (n=1): STOP ×1; by rule 0/1, emotional 0/1.\n')
    expect(text).toContain('- Day end: not ended by him.\n')
    const v8 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(facts), facts_version: 8 })))
    expect(dayMarkdown({ ...base, snapshot: { ...snapshot, facts: v8 } })).not.toContain('- Missed setups:')
  })

  /** SETUP-BULK-1 (D-1187): said under the play, only when true — the play's own lines are `markdown-play.ts`'s. */
  it('says under a trade’s play that it was named after the close — only when it was, and nothing for a card with no play', () => {
    const played = { ...trade, setup_id: SETUP.id }
    const withPlay = { ...base, cards: [plan, played, result, note] }
    expect(dayMarkdown({ ...withPlay, namedAfterClose: new Set([trade.id]) })).toContain('- Setup: SP2L v1.0\n- Setup named after the close.\n')
    expect(dayMarkdown(withPlay)).toContain('- Setup: SP2L v1.0\n')
    expect(dayMarkdown(withPlay)).not.toContain('named after the close')
    expect(dayMarkdown({ ...base, namedAfterClose: new Set([trade.id]) })).not.toMatch(/- Setup: |named after the close/)
  })

  /** GREEN-1 (D-659): the card's stamp line, in English with his word in brackets; a card with no stamps has none. */
  it('writes a trade’s stamps as one line under its position, and nothing for a card without them', () => {
    const stamps = {
      has_plan: true, plan_age_min: 15, since_last_loss_min: null, trade_no: 1, streak_before: [],
      session: 'london' as const, minutes_to_ny_open: null, entry_mood: 'CALM' as const, entry_source: null, alive_tomorrow: null, setup_outside: false,
    }
    const stamped = dayMarkdown({ ...base, stamps: { [trade.id]: stamps } })
    expect(stamped).toContain('- Entry: london · trade 1 · plan 15 min before entry · mood calm (آرام/متمرکز)\n')
    expect(text).not.toContain('- Entry: ')
    expect(dayMarkdown({ ...base, stamps: { [trade.id]: { ...stamps, has_plan: false, plan_age_min: null, session: null, trade_no: null, entry_mood: null } } }))
      .toContain('- Entry: no plan\n')
  })

  /**
   * SMB7-B (D-935): the five context answers after the open, as one line under the trade — «نمی‌دانم» and a skip in words,
   * all skipped as one word — and **nothing for a trade never asked**: no key, or no field at all (an older caller).
   * Red-proof, against this file alone: `contextLine` not called by `cardFacts` — the first case red.
   */
  it('writes a trade’s five context answers as one line, all skipped as one word, and nothing for a trade never asked', () => {
    const answers = { fresh_move: 'YES', volume: 'NO', institutions: 'UNKNOWN', catalyst: 'SKIPPED', strength: 'SKIPPED' } as const
    expect(dayMarkdown({ ...base, contextAnswers: { [trade.id]: answers } }))
      .toContain('- Context after the open: fresh move yes · volume no · institutions don’t know · catalyst skipped · strength skipped\n')
    const skipped = { fresh_move: 'SKIPPED', volume: 'SKIPPED', institutions: 'SKIPPED', catalyst: 'SKIPPED', strength: 'SKIPPED' } as const
    expect(dayMarkdown({ ...base, contextAnswers: { [trade.id]: skipped } })).toContain('- Context after the open: skipped\n')
    expect(dayMarkdown({ ...base, contextAnswers: {} })).not.toContain('Context after the open')
    expect(text).not.toContain('Context after the open')
  })

  it('writes the frozen entries line of a v7 snapshot, and none for an older one', () => {
    expect(text).toContain('- Entry context: plan to entry, median no trade had a plan; under 10 min or no plan 0/1; within 15 min of a loss 0/1; mood at first entry not recorded.')
    const v6 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(facts), facts_version: 6, entry: undefined, ceiling: undefined })))
    expect(dayMarkdown({ ...base, snapshot: { ...snapshot, facts: v6 } })).not.toContain('- Entry context:')
  })

  it('opens with the day, the account by name and its number masked, and the fixed instructions', () => {
    expect(text.startsWith('# Trading day 2026-10-12 — FeneFX (MetaTrader account …6938)\n')).toBe(true)
    expect(text).toContain('> - Give observations, not advice.')
    expect(text).toContain('> - One day is not a pattern')
    expect(text).not.toContain('96938')
  })

  it('carries his answers verbatim and the frozen facts, each figure with its n', () => {
    expect(text).toContain('- Best thing today: منتظر ستاپ ماندم')
    expect(text).toContain('- Biggest mistake: (no answer)')
    expect(text).toContain('- Discipline (1–5, his own rating): 4')
    expect(text).toContain(`Reviewed. Snapshot \`${snapshot.id}\`, taken 2026-10-13T09:30:00+03:30, app \`${'a'.repeat(40)}\`.`)
    // Entered at 4394.80 against a stop of 4389.41: 5.39 × 0.02 lot × 100.00 = 10.78 USD at risk, so −9.42 is −0.87 R.
    expect(text).toContain('- Trades: n=1, closed 1; net -9.42 USD; sum -0.87 R (n=1).')
    expect(text).toContain('- Profit lock: not measured.')
    expect(text).toContain('- Daily budget: not measured; most of it used: not measured; most open risk: not measured; balance at day start: not measured.')
    expect(text).toContain('- Analysis accuracy — no analysis: plans 1, filled 1, reached target 0, hit stop 1, undecided 0.')
  })

  /** CTX-1: the day's context and every change of it, with its time and his reason; the frozen block says the final call. */
  it('says the day had no context, and a day with calls lists each in order', () => {
    expect(text).toContain('## Day context\n\nNot set: he gave this day no context, so no position was weighted by one.')
    expect(text).toContain('- Day context: not set (calls n=0).')
    const calls = [
      { context: 'DOWN' as const, set_at: `${DAY}T08:10:00+03:30`, note: 'زیر سقف دیروز' },
      { context: 'RANGE' as const, set_at: `${DAY}T09:43:00+03:30`, note: '' },
    ]
    const withCalls = dayMarkdown({ ...base, contexts: calls })
    expect(withCalls).toContain('The day ended as range. Every call he made, in order (n=2):')
    expect(withCalls).toContain(`- down, set ${DAY}T08:10:00+03:30 — his reason: زیر سقف دیروز\n- range, set ${DAY}T09:43:00+03:30\n`)
    expect(withCalls.indexOf('## Day context')).toBeLessThan(withCalls.indexOf('## Review'))
    // FIELD-1F (owner's answer Q5): the calls on one line, at his time.
    expect(withCalls).toContain(`- range, set ${DAY}T09:43:00+03:30\n\nSequence: down 08:10 → range 09:43\n`)
    expect(text).not.toContain('Sequence:')
  })

  /** FIELD-1F (D-616): «حال و هوا» — English heading, his Farsi in brackets, every change at his time with its note. */
  it('says the day had no mood, and a day with moods lists each in order with its note — and the frozen line in the review', () => {
    expect(text).toContain('## Mood (حال و هوا)\n\nNot recorded (ثبت نشده): he set no mood this day.\n')
    expect(text).toContain('- Mood: not recorded (changes n=0).')
    const moods = [
      { mood: 'CALM' as const, at: `${DAY}T05:05:00.000Z`, note: 'خواب خوب' },
      { mood: 'IMPATIENT' as const, at: `${DAY}T09:12:00.000Z`, note: null },
    ]
    const withMoods = dayMarkdown({ ...base, moods, snapshot: { ...snapshot, facts: { ...facts, mood: { changes: moods } } } })
    expect(withMoods).toContain('## Mood (حال و هوا)\n\nEvery change he set, in order (n=2):\n\n- 05:05 · calm (آرام/متمرکز) — note: خواب خوب\n- 09:12 · impatient (بی‌قرار/عجول)\n')
    expect(withMoods).toContain('- Mood: calm → impatient (changes n=2).')
    expect(withMoods.indexOf('## Day context')).toBeLessThan(withMoods.indexOf('## Mood'))
    expect(withMoods.indexOf('## Mood')).toBeLessThan(withMoods.indexOf('## Review'))
    // A snapshot from before v5 froze no mood, and the review's list says nothing of one.
    const v4 = StoredDayFactsSchema.parse(JSON.parse(JSON.stringify({ ...withoutV9(facts), facts_version: 4, mood: undefined, prop: undefined, entry: undefined, ceiling: undefined })))
    expect(dayMarkdown({ ...base, snapshot: { ...snapshot, facts: v4 } })).not.toContain('- Mood:')
  })

  /**
   * SMB7-C (S2, S8): the day's routine row — «تأیید پرپ», «آیین پیش‌بازار», the strength and what was passed by — after the
   * mood and before the day's end; written on a day with a routine row or a prep card, «نه» said plainly. PREP-1's
   * section keeps only its cross-check, and only when the two readings differ.
   */
  it('writes the routine row, says «نه» on a prep day without one, and the prep section only for a differing cross-check', () => {
    expect(text).not.toContain('## Routine')
    expect(text).not.toContain('## Prep')
    const routine = { account_id: ACCOUNT, broker_day: '2026-11-10', prep_confirmed_at: '2026-11-10T10:02:41+03:30', strength: 'STRONG' as const, no_trade_card_id: null, finished_at: '2026-11-10T10:14:05+03:30', skipped_steps: ['MORNING' as const, 'SILENCE' as const] }
    const done = dayMarkdown({ ...base, routine, prep: [{ symbol: 'XAUUSD', cross: { state: 'agree' } }] })
    expect(done).toContain('## Routine (آیین پیش‌بازار)\n\nتأیید پرپ: 10:02\nآیین پیش‌بازار: انجام شد 10:14\nقدرت روز: قوی\nرد شده: کارت صبح، پنج دقیقه سکوت\n\n')
    expect(done).not.toContain('## Prep')
    expect(done.indexOf('## Mood')).toBeLessThan(done.indexOf('## Routine'))
    expect(done.indexOf('## Routine')).toBeLessThan(done.indexOf('## Day end'))
    // A prep day he did nothing of: the section says so. No «پرپ انجام شد» anywhere — no second fact (S2).
    const none = dayMarkdown({ ...base, prep: [{ symbol: 'XAUUSD', cross: { state: 'differ', delta_bp: 230, labels_differ: false } }] })
    expect(none).toContain('## Routine (آیین پیش‌بازار)\n\nتأیید پرپ: نه\nآیین پیش‌بازار: نه\n\n## Prep (پرپ)\n\nاختلاف محاسبه با اندیکاتور — یکی خطا دارد\n\n')
    expect(none).not.toContain('پرپ انجام شد')
    // Only the press: confirmed on the card, the flow never finished — no strength, no skipped line.
    expect(dayMarkdown({ ...base, routine: { ...routine, strength: null, finished_at: null, skipped_steps: null } })).toContain('## Routine (آیین پیش‌بازار)\n\nتأیید پرپ: 10:02\nآیین پیش‌بازار: نه\n\n')
    // Two symbols' prep (data-integrity-reviewer, PREP-1): each warning names its own, so neither speaks for the other.
    const two = dayMarkdown({ ...base, prep: [{ symbol: 'US30', cross: { state: 'none' } }, { symbol: 'XAUUSD', cross: { state: 'differ', delta_bp: 0, labels_differ: true } }] })
    expect(two).toContain('## Prep (پرپ)\n\nXAUUSD: اختلاف محاسبه با اندیکاتور — یکی خطا دارد\n\n')
  })

  /** WRAP-2 (D-566): «روز خبر: CPI 16:00» — in the header as the calendar reads it now, in the review as it was frozen. */
  it('says the news day in the header — its releases at his time, no news, or unknown — and the frozen one in the review', () => {
    const cpi = { name: 'CPI m/m', currency: 'USD', at: `${DAY}T16:00:00+03:30` }
    const nfp = { name: 'Nonfarm Payrolls', currency: 'USD', at: `${DAY}T16:00:00+03:30` }
    const withNews = dayMarkdown({ ...base, news: { state: 'known', events: [cpi, nfp] } })
    expect(withNews.split(EOL)[2]).toBe('**News day: CPI m/m 16:00 (USD), Nonfarm Payrolls 16:00 (USD) — the trader’s local time (n=2).**')
    expect(dayMarkdown({ ...base, news: { state: 'known', events: [] } })).toContain('**News day: no — no high-impact release on this account’s currencies.**')
    expect(text).toContain('**News day: unknown — the recorder’s calendar does not cover this day.**')
    // The snapshot's own facts (v3) were frozen with no calendar: said in the review's list as unknown.
    expect(text).toContain('- News day: unknown — the recorder’s calendar does not cover this day.')
    const frozen = { ...snapshot, facts: { ...facts, news: { state: 'known' as const, events: [cpi] } } }
    expect(dayMarkdown({ ...base, snapshot: frozen })).toContain('- News day: CPI m/m 16:00 (USD) — the trader’s local time (n=1).')
  })

  it('lists every card in time order with its own text, prices at the instrument’s scale, and plan against execution', () => {
    const at = ['### 09:50 #plan', '### 10:05 #trade', '### 10:40 #result', '### 11:00 #note'].map((heading) => text.indexOf(heading))
    expect(at.every((index) => index > 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    expect(text).toContain('پلن خرید از کف آسیا')
    expect(text).toContain('- Scenario: breakout')
    expect(text).toContain('- Position: XAUUSD LONG, entry 4394.80, stop 4389.41, target 4403.54, lots 0.02')
    expect(text).toContain('- Plan against execution: entry planned 4394.12 / executed 4394.80 (difference 0.68 higher); stop planned 4389.41 / executed 4389.41 (difference 0.00); target planned 4403.54 / executed 4403.54 (difference 0.00)')
    expect(text).toContain('- Net: -9.42 USD')
    expect(text).toContain('- Exit price: 4389.41 (STOP)')
    expect(text).toContain('خسته بودم.')
  })

  /** STOP-HIST-1 (D-572): under the position, its stop and target moves — the facts' own steps, the broker's clock. */
  it('lists a trade’s stop and target moves under its position, and nothing for one that never moved', () => {
    const moves = { [trade.id]: [
      { level: 'SL' as const, broker_time: `${DAY}T12:31:00`, price_scaled: 438_500, price_scale: 100, widened: true, gap: false },
      { level: 'SL' as const, broker_time: null, price_scaled: 439_412, price_scale: 100, widened: false, gap: true },
      { level: 'TP' as const, broker_time: `${DAY}T12:40:00`, price_scaled: 440_500, price_scale: 100, widened: true, gap: false },
    ] }
    const moved = dayMarkdown({ ...base, moves })
    expect(moved).toContain(`- Stop moves (broker time): 4385.00 at 12:31:00 (away from entry) → 4394.12 not recorded${EOL}`)
    expect(moved).toContain(`- Target moves (broker time): 4405.00 at 12:40:00 (away from entry)${EOL}`)
    expect(text).not.toContain('moves (broker time)')
  })

  /** NOTE-1B (D-975): every card's reference id beside its hashtag — what he types back as `#N-7K3QM`, here and to Claude. */
  it('prints each card\'s reference id after its hashtag, before ★ and his tags', () => {
    for (const card of [plan, trade, result, note]) {
      expect(card.ref).toMatch(/^[PTRN]-[0-9A-HJKMNP-TV-Z]{5}$/)
      expect(text).toContain(`${getCardKind(card.kind).hashtag} ${String(card.ref)}${EOL}`)
    }
  })

  /** FIELD-1D (D-597): ★ and his tags after a card's heading, in his order; a card with neither keeps its bare heading. */
  it('marks a starred card and its tags after its heading', () => {
    const marked = dayMarkdown({ ...base, cards: [plan, { ...trade, starred: 1 }, result, note], tags: { [trade.id]: ['📰 news', 'A+'], [note.id]: ['tired'] } })
    expect(marked).toContain(`### 10:05 #trade ${String(trade.ref)} ★ [📰 news] [A+]${EOL}`)
    expect(marked).toContain(`### 11:00 #note ${String(note.ref)} [tired]${EOL}`)
    expect(marked).toContain(`### 09:50 #plan ${String(plan.ref)}${EOL}`)
    expect(text).not.toContain('★')
  })

  /** DAY-PIN-1 (D-1118): the day's mark, one word after ★ and before his tags — on a child and at either place alike; an untacked card's heading is as it was. */
  it('says a tacked card after its ★, before its tags', () => {
    const marked = dayMarkdown({ ...base, cards: [{ ...plan, day_tack: 2 }, { ...trade, starred: 1, day_tack: 1 }, result, note], tags: { [trade.id]: ['A+'] } })
    expect(marked).toContain(`### 10:05 #trade ${String(trade.ref)} ★ (tacked) [A+]${EOL}`)
    expect(marked).toContain(`### 09:50 #plan ${String(plan.ref)} (tacked)${EOL}`)
    expect(marked).toContain(`### 11:00 #note ${String(note.ref)}${EOL}`)
    expect(text).not.toContain('(tacked)')
  })

  /** FIELD-1E (D-607, Q6): each save after the creation, in order — local time, who, field names in Farsi, never a value. */
  it('writes a card’s «تاریخچهٔ تغییرات» — time, actor and field names only — and nothing for a card never changed', () => {
    const at = (seq: number, actor: CardRevision['actor'], changes: CardRevision['changes'], images: Pick<CardRevision, 'images_added' | 'images_removed'> = { images_added: [], images_removed: [] }): CardRevision => ({
      id: seq + 1, card_id: trade.id, at: `2026-10-12T0${String(seq)}:00:00.000Z`, actor, changes, seq, batch_id: null, batch_role: null, ...images,
    })
    const revisions = { [trade.id]: [
      at(2, 'sync', [{ field: 'commission_minor', from: null, to: -700 }]),
      at(0, 'owner', [{ field: 'body', from: null, to: 'ورود با شکست' }]),
      at(1, 'owner', [{ field: 'stop_price_scaled', from: 438_500, to: 439_000 }, { field: 'body', from: 'ورود', to: 'ورود با شکست — خیلی زود' }], { images_added: [{ path: 'm/a.png', name: 'chart.png' }], images_removed: [] }),
    ] }
    const written = dayMarkdown({ ...base, revisions })
    expect(written).toContain(`#### تاریخچهٔ تغییرات${EOL}${EOL}- L2026-10-12T01:00 · دستی · حد ضرر، توضیحات، تصویر اضافه شد${EOL}- L2026-10-12T02:00 · همگام‌سازی · کمیسیون${EOL}`)
    expect(written).not.toContain('439000')
    expect(written).not.toContain('خیلی زود')
    expect(written.match(/تاریخچهٔ تغییرات/g)).toHaveLength(1)
    expect(dayMarkdown({ ...base, revisions: { [note.id]: [at(0, 'owner', [])] } })).not.toContain('تاریخچهٔ تغییرات')
  })

  it('names an image by its file inside the package, and holds no path outside it', () => {
    expect(text).toContain('![](images/chart-1.png)')
    expect(/[A-Za-z]:\\|\/media\/|\.\.\//.test(text)).toBe(false)
  })

  it('says a day was changed after its review, and that the figures are the snapshot’s', () => {
    expect(dayMarkdown({ ...base, changedAfterReview: true })).toContain('**Changed after review**')
    expect(text).not.toContain('Changed after review')
  })

  it('says "not reviewed" for a day with no saved review — no computed block, no answers, the cards all the same', () => {
    const bare = dayMarkdown({ ...base, review: null, snapshot: null })
    expect(bare).toContain('Not reviewed: no review of this day has been saved')
    expect(bare).not.toContain('Computed facts')
    expect(bare).not.toContain('Best thing today')
    expect(bare).toContain('### 10:05 #trade')
  })

  /** AI-1C (D-828, the owner's ruling): the day's «گفت‌وگو» in day.md itself — after the cards, before the files. */
  it('writes the day’s «گفت‌وگو» verbatim after the cards — a failed answer as one line — and nothing for a day without one', () => {
    expect(text).not.toContain('«گفت‌وگو»')
    const thread = [
      { role: 'USER' as const, body: 'ورود ۱۰:۰۵ درست بود؟', gate: 'ANY' as const, outcome: null, created_at: `${DAY}T10:30:00+03:30` },
      { role: 'AI' as const, body: 'ناتمام', gate: 'ANY' as const, outcome: 'FAILED' as const, created_at: `${DAY}T10:31:00+03:30` },
      { role: 'AI' as const, body: 'ورود با شکست بود.', gate: 'ANY' as const, outcome: 'ANSWERED' as const, created_at: `${DAY}T10:32:00+03:30` },
    ]
    const written = dayMarkdown({ ...base, thread })
    const section = [
      '## «گفت‌وگو» (messages n=3)', '',
      `### L${DAY}T10:30, ANY — his question`, '', 'ورود ۱۰:۰۵ درست بود؟', '',
      `- L${DAY}T10:31, ANY — Claude: no answer (the call failed).`, '',
      `### L${DAY}T10:32, ANY — Claude`, '', 'ورود با شکست بود.', '',
      '## Files',
    ].join(EOL)
    expect(written).toContain(section)
    expect(written).not.toContain('ناتمام')
    expect(written.indexOf('### 11:00 #note')).toBeLessThan(written.indexOf('«گفت‌وگو»'))
  })
})
