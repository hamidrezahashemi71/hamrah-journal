import { describe, expect, it } from 'vitest'

import { emptiedPlanLinesText, isPlanLinesFileName, planLinesFileName, planLinesText, planRowsOf, type PlanLinesCard } from './file.ts'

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
  id: ID_A, occurred_at: '2026-11-11T10:42:00+03:30', direction: 'LONG', entry_price_scaled: 410705, stop_price_scaled: 410000, target_price_scaled: 412110, ...over,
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
    expect(isPlanLinesFileName('plans_96440_XAUUSD.csv')).toBe(true)
    expect(isPlanLinesFileName('96440_XAUUSD_20261111.csv')).toBe(false)
  })
})
