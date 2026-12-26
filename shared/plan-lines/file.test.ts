import { describe, expect, it } from 'vitest'

import { emptiedPlanLinesText, planLinesFileName, planLinesText, planRowsOf, type PlanLinesCard } from './file.ts'
import { isJournalFileName } from './names.ts'

/**
 * **The plans file, byte for byte** (PLAN-LINES-1, D-960) — the bytes `indicator/HamrahPlanLines.mqh` reads (its
 * self-test L1–L4 holds the same shape from the other side). No test here can run MQL5 (D-314).
 */
const EOL = '\r\n'
const HEAD = `#hamrah-plans v1,96440,XAUUSD,2026-11-11${EOL}plan_id,label,side,kind,price,source${EOL}`
const ID_A = '11111111-1111-4111-8111-000000000001'
const ID_B = '11111111-1111-4111-8111-000000000002'
const ID_C = '11111111-1111-4111-8111-000000000003'

const plan = (over: Partial<PlanLinesCard>): PlanLinesCard => ({
  id: ID_A, occurred_at: '2026-11-11T10:42:00+03:30', direction: 'LONG', entry_price_scaled: 410705, stop_price_scaled: 410000, target_price_scaled: 412110, body: '', ...over,
})

const fileOf = (cards: readonly PlanLinesCard[], scale = 100): string =>
  planLinesText({ login: 96440, symbol: 'XAUUSD', brokerDay: '2026-11-11', rows: cards.flatMap((card) => planRowsOf(card, scale)) })

describe('the file for 0, 1 and 3 marked plans', () => {
  it('no plan marked: the envelope, its day, and #end,0 — still a whole file', () => {
    expect(fileOf([])).toBe(`${HEAD}#end,0${EOL}`)
  })

  it('one whole plan: E, S, T in that order, at the instrument’s scale', () => {
    expect(fileOf([plan({})])).toBe(
      `${HEAD}${ID_A},LONG 10:42,LONG,E,4107.05,field${EOL}${ID_A},LONG 10:42,LONG,S,4100.00,field${EOL}${ID_A},LONG 10:42,LONG,T,4121.10,field${EOL}#end,3${EOL}`,
    )
  })

  it('a two-target plan is the same file, byte for byte: its T is the first target (PLAN-PARTS-2, D-1243)', () => {
    const two = { ...plan({}), target2_price_scaled: 413_000, part1_lots_hundredths: 9 }
    expect(fileOf([two])).toBe(fileOf([plan({})]))
  })

  it('three plans in the order given, each with only the rows it has', () => {
    const text = fileOf([
      plan({}),
      plan({ id: ID_B, occurred_at: '2026-11-11T11:05:00+03:30', direction: 'SHORT', entry_price_scaled: 413439, stop_price_scaled: null, target_price_scaled: null }),
      plan({ id: ID_C, occurred_at: '2026-11-11T11:20:00+03:30', direction: null, entry_price_scaled: null }),
    ])
    expect(text.split(EOL)).toEqual([
      '#hamrah-plans v1,96440,XAUUSD,2026-11-11',
      'plan_id,label,side,kind,price,source',
      `${ID_A},LONG 10:42,LONG,E,4107.05,field`,
      `${ID_A},LONG 10:42,LONG,S,4100.00,field`,
      `${ID_A},LONG 10:42,LONG,T,4121.10,field`,
      `${ID_B},SHORT 11:05,SHORT,E,4134.39,field`,
      `${ID_C},11:20,,S,4100.00,field`,
      `${ID_C},11:20,,T,4121.10,field`,
      '#end,6',
      '',
    ])
  })
})

/**
 * **A line he switched off in «پنل پلن‌ها» has no row** (UX-11 item 3, D-1067) — the format unchanged: the indicator draws
 * each row on its own and takes a row that left the file off the chart (`PlanGone`, its self-test L3). Red-proof, against
 * this file alone: the switch's check dropped from `planRowsOf` — both cases red.
 */
describe('the plan’s line switches', () => {
  const rowsOf = (lines: { entry: boolean; stop: boolean; target: boolean }, card: PlanLinesCard = plan({})): string =>
    planLinesText({ login: 96440, symbol: 'XAUUSD', brokerDay: '2026-11-11', rows: planRowsOf(card, 100, lines) })

  it('entry and target only: the two rows, E then T, and #end,2', () => {
    expect(rowsOf({ entry: true, stop: false, target: true })).toBe(
      `${HEAD}${ID_A},LONG 10:42,LONG,E,4107.05,field${EOL}${ID_A},LONG 10:42,LONG,T,4121.10,field${EOL}#end,2${EOL}`,
    )
  })

  it('the target alone: its one row, and #end,1 — a prep plan’s ≈ lines switched off the same way', () => {
    expect(rowsOf({ entry: false, stop: false, target: true })).toBe(`${HEAD}${ID_A},LONG 10:42,LONG,T,4121.10,field${EOL}#end,1${EOL}`)
    const prep = plan({ entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null, body: 'ورود ≈ 4107.05\nاستاپ ≈ 4111.32' })
    expect(rowsOf({ entry: false, stop: true, target: true }, prep)).toBe(`${HEAD}${ID_A},LONG 10:42,LONG,S,4111.32,approx${EOL}#end,1${EOL}`)
  })
})

describe('what a row says', () => {
  it('the label is the side and the card’s own clock, read off the stored string', () => {
    expect(planRowsOf(plan({ occurred_at: '2026-11-11T23:30:00+03:30' }), 100)[0]?.label).toBe('LONG 23:30')
  })

  it('a price at a three-digit instrument keeps its three digits', () => {
    expect(planRowsOf(plan({ entry_price_scaled: 4107055, stop_price_scaled: null, target_price_scaled: null }), 1000)).toEqual([
      { plan_id: ID_A, label: 'LONG 10:42', side: 'LONG', kind: 'E', price: '4107.055', source: 'field' },
    ])
  })

  it('a plan with no price writes no row', () => {
    expect(planRowsOf(plan({ entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null }), 100)).toEqual([])
  })

  it('refuses a field the indicator could not read — never a row quietly dropped on the chart', () => {
    const row = planRowsOf(plan({}), 100)[0]
    expect(row).toBeDefined()
    if (row === undefined) return
    expect(() => planLinesText({ login: 96440, symbol: 'XAUUSD', brokerDay: '2026-11-11', rows: [{ ...row, label: 'LONG, 10:42' }] })).toThrow()
    expect(() => planLinesText({ login: 96440, symbol: 'XAUUSD', brokerDay: '2026-11-11', rows: [{ ...row, label: 'خرید' }] })).toThrow()
    expect(() => planLinesText({ login: 96440, symbol: 'XAUUSD', brokerDay: '2026-11-11', rows: [{ ...row, plan_id: 'a,b' }] })).toThrow()
  })
})

/**
 * **A prep plan before its trigger** (UX-8 A1b, D-977): its boxes are empty and its text says `ورود ≈` and `استاپ ≈`;
 * the chart keeps both as dotted `approx` lines, a typed box winning per kind. Only those two lines are read
 * (scope-warden). Red-proof, this file alone: `planRowsOf` without the approx branch — the prep plan drew nothing.
 */
describe('a prep plan before its trigger', () => {
  const PREP = [
    'PDH 4107.05 ×2 — پرپ خودکار 09:30',
    'ورود ≈ 4107.05 — تاچ دوم + کندل برگشتی، بعد از تریگر',
    'استاپ ≈ 4111.32 (لبه + 1.0×ATR5 4.27)',
    'تارگت ≈ ورود − 2R → 4098.51',
  ].join('\n')
  const empty = { direction: 'SHORT', entry_price_scaled: null, stop_price_scaled: null, target_price_scaled: null } as const

  it('draws the text’s ≈ entry and stop, dotted — and no target', () => {
    expect(fileOf([plan({ ...empty, body: PREP })])).toBe(`${HEAD}${ID_A},SHORT 10:42,SHORT,E,4107.05,approx${EOL}${ID_A},SHORT 10:42,SHORT,S,4111.32,approx${EOL}#end,2${EOL}`)
  })

  it('a typed box wins over its ≈ line; the English labels read the same', () => {
    expect(planRowsOf(plan({ ...empty, entry_price_scaled: 410_800, body: PREP }), 100).map((row) => [row.kind, row.price, row.source])).toEqual([['E', '4108.00', 'field'], ['S', '4111.32', 'approx']])
    expect(planRowsOf(plan({ ...empty, body: 'Entry ≈ 4107.05 — after the trigger\nStop ≈ 4111.32 (edge + 1.0×ATR5 4.27)' }), 100).map((row) => row.price)).toEqual(['4107.05', '4111.32'])
  })

  it('a figure finer than the symbol, a label not at a line’s start, or no ≈ line at all draws nothing', () => {
    expect(planRowsOf(plan({ ...empty, body: 'ورود ≈ 4107.055 — x' }), 100)).toEqual([])
    expect(planRowsOf(plan({ ...empty, body: 'یادداشت: ورود ≈ 4107.05' }), 100)).toEqual([])
    expect(planRowsOf(plan({ ...empty, body: 'OR-H buy' }), 100)).toEqual([])
  })
})

describe('a file no one asks for any more', () => {
  it('is emptied: its header and day kept, its rows gone — and an emptied one stays as it is', () => {
    const emptied = `${HEAD}#end,0${EOL}`
    expect(emptiedPlanLinesText(fileOf([plan({})]))).toBe(emptied)
    expect(emptiedPlanLinesText(emptied)).toBe(emptied)
  })

  it('is left alone when it is not a plans file', () => {
    expect(emptiedPlanLinesText('')).toBeNull()
    expect(emptiedPlanLinesText(`something else${EOL}#end,0${EOL}`)).toBeNull()
  })
})

describe('the name', () => {
  it('carries the login first, and is the journal’s — never one of the indicator’s prep files', () => {
    expect(planLinesFileName(96440, 'XAUUSD')).toBe('plans_96440_XAUUSD.csv')
    expect(isJournalFileName('plans_96440_XAUUSD.csv')).toBe(true) // exact patterns since CHART-1 (names.test.ts)
    expect(isJournalFileName('96440_XAUUSD_20261111.csv')).toBe(false)
  })
})
