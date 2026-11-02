import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { BREAKOUT_BUCKETS } from '../../../shared/breakout/buckets.ts'
import { ROOT } from '../../../shared/source-files.ts'
import { ACCOUNT, breakout, day, plan, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

/**
 * **BRK-3 A, «پیش‌بینی بریک‌اوت»** (the BRK-3 brief; D-907) — every stamped plan of the range, taken or not, bucketed by
 * BRK-1's figures through `shared/breakout/buckets.ts` (the shared definitions, never a copy): triggered, FOLLOWED, and
 * the money and R of the closed trades recorded from them. Red-proofs, each against this file alone: an untaken plan
 * left out (the anticipation sample would be his execution's); NO_TRIGGER counted as triggered.
 */
const D1 = '2026-10-20'
const { tightBelow } = BREAKOUT_BUCKETS.compressionBp

describe('breakout anticipation — over every stamped plan, taken or not', () => {
  const tight = ['FOLLOWED', 'FOLLOWED', 'FOLLOWED', 'STOPPED', 'STOPPED', 'FAILED'].map((outcome) => ({ plan: plan(D1), outcome, bp: String(tightBelow - 1) }))
  const others = [
    { plan: plan(D1), outcome: 'NO_TRIGGER', bp: String(tightBelow) },
    { plan: plan(D1), outcome: null, bp: String(tightBelow) },
    { plan: plan(D1), outcome: 'FOLLOWED', bp: null },
  ]
  const all = [...tight, ...others]
  const takenOf = (index: number) => tight[index]?.plan.card_id ?? ''
  const report = statsOf(tables({
    days: [day(D1)],
    plans: all.map((one) => one.plan),
    breakouts: [
      ...all.map((one) => breakout(one.plan.card_id ?? '', D1, { brk_outcome: one.outcome, brk_compression_bp: one.bp })),
      breakout('t-own', D1, { kind: 'TRADE', brk_compression_bp: '100' }),
    ],
    trades: [
      trade(D1, '09:00', { from_plan_card_id: takenOf(0), net: '4.00', r: '0.40' }),
      trade(D1, '09:30', { from_plan_card_id: takenOf(3), net: '-2.00', r: '-0.20' }),
      trade(D1, '10:00', { net: '9.00', r: '0.90' }),
    ],
  }), { account: ACCOUNT, from: D1, to: D1 }).breakouts

  it('counts the stamped plans and the untriggered, and buckets the triggered — taken and untaken alike', () => {
    expect([report.stamped_n, report.no_trigger_n]).toEqual([8, 1])
    expect(report.cells.filter((cell) => cell.dimension === 'compression')).toEqual([
      { dimension: 'compression', key: 'TIGHT', triggered_n: 6, followed_n: 3, follow_bp: 5000, taken: { n: 2, sum: { net_minor: 200, r_hundredths: 20, r_n: 2 }, per_trade: { net_minor: 100, r_hundredths: 10, r_n: 2 } } },
      { dimension: 'compression', key: null, triggered_n: 1, followed_n: 1, follow_bp: 10000, taken: { n: 0, sum: { net_minor: 0, r_hundredths: null, r_n: 0 }, per_trade: null } },
    ])
  })

  it('lists no bucket that holds no triggered plan, and reads a dimension BRK-1 left unread as «نامعلوم»', () => {
    expect(report.cells.some((cell) => cell.dimension === 'compression' && cell.key === 'MID')).toBe(false)
    expect(report.cells.filter((cell) => cell.dimension === 'session')).toEqual([expect.objectContaining({ key: null, triggered_n: 7 })])
  })

  it('holds no edge of its own — the buckets are the shared definitions', () => {
    const code = (file: string): string => readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    for (const file of ['server/domain/stats/breakouts.ts', 'server/domain/stats/breakout-rows.ts']) {
      expect(code(file)).toContain("from '../../../shared/breakout/buckets.ts'")
      expect(code(file).match(/\b(6_?000|8_?000|150|15|1\.5)\b/g) ?? []).toEqual([])
    }
  })
})
