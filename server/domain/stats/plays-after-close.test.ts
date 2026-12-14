import { describe, expect, it } from 'vitest'

import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsMarkdown } from './markdown.ts'
import { statsOf } from './report.ts'

/**
 * **A play named after the close is judged apart** (SETUP-BULK-1, D-1188; his ruling of 2026-12-02 11:16), from datasets as
 * the CSV holds them. Red-proofs, each against this file alone, after a green no-op: the per-play table still counting
 * such a trade; the second table losing one; the cell of its play still holding it; «Main» by tags still counting it.
 */
const D1 = '2026-12-01'
const scope = { account: ACCOUNT, from: D1, to: D1 }
const play = (name: string, version: string, after: 'Y' | 'N') => ({ setup: `${name} v${version}`, setup_name: name, setup_version: version, setup_named_after_close: after })
const main = (after: 'Y' | 'N') => ({ setup: 'Main', setup_name: 'Main', setup_named_after_close: after })

const TRADES = [
  trade(D1, '09:00', { net: '9.42', r: '2.00', ...play('BLSH', '1.0', 'N') }),
  trade(D1, '09:10', { net: '-4.71', r: '-1.00', ...play('BLSH', '1.0', 'Y') }),
  trade(D1, '09:20', { net: '2.35', r: '0.50', ...play('BLSH', '1.1', 'Y') }),
  trade(D1, '09:30', { net: '4.71', r: '1.00', ...play('SP2L', '1.0', 'Y') }),
  trade(D1, '09:40', { net: '-4.71', r: '-1.00', ...main('N'), tags: 'news' }),
  trade(D1, '09:50', { net: '7.00', ...main('Y'), tags: 'news' }),
  trade(D1, '10:00', { net: '-1.00' }), // never tagged: it names no play, so nothing was named late
]
const report = statsOf(tables({ days: [day(D1)], trades: TRADES }), scope)
const cellN = (key: string | null): number | undefined =>
  [...report.works, ...report.costs, ...report.small].find((cell) => cell.dimension === 'setup' && cell.key === key)?.amount.n

describe('the per-play table, and the trades named after their close', () => {
  it('keeps in the first table only the plays named at trade time, with the never-tagged', () => {
    expect(report.plays.map((row) => [row.play, row.n, row.total.net_minor, row.versions.map((version) => [version.version, version.n])])).toEqual([
      ['BLSH', 1, 942, [['1.0', 1]]], [null, 1, -100, []], ['Main', 1, -471, []],
    ])
  })

  it('groups the rest by the play’s name alone, with the same figures, by net', () => {
    expect(report.plays_after_close.map((row) => [row.play, row.n, row.wins_n, row.win_bp, row.total.net_minor, row.expectancy.r_n])).toEqual([
      ['Main', 1, 1, 10_000, 700, 0], ['SP2L', 1, 1, 10_000, 471, 1], ['BLSH', 2, 1, 5_000, -236, 2],
    ])
    expect(Object.keys(report.plays_after_close[0] ?? {})).not.toContain('versions')
  })

  it('puts every closed trade in exactly one of the two: their n add up to the closed trades', () => {
    const sum = (rows: readonly { readonly n: number }[]): number => rows.reduce((total, row) => total + row.n, 0)
    expect(sum(report.plays) + sum(report.plays_after_close)).toBe(report.closed_n)
    expect(statsOf(tables({ days: [day(D1)], trades: TRADES.filter((one) => one.setup_named_after_close !== 'Y') }), scope).plays_after_close).toEqual([])
  })

  it('gives them one cell of the play dimension, never their play’s, and says it in words in stats.md', () => {
    expect([cellN('AFTER_CLOSE'), cellN('BLSH v1.0'), cellN('BLSH v1.1'), cellN('SP2L v1.0'), cellN('Main'), cellN(null)]).toEqual([4, 1, undefined, undefined, 1, 1])
    const markdown = statsMarkdown(report, { accountName: 'Alpari', maskedLogin: null })
    expect(markdown).toContain('- setup named after the close: n 4')
    expect(markdown).not.toContain('AFTER_CLOSE')
  })

  it('leaves them out of «Main» by tags, and marks them in the trade table', () => {
    expect(report.main_tags.map((row) => [row.tag, row.n])).toEqual([['news', 1]])
    expect(report.trades.filter((line) => line.setup_named_after_close).map((line) => line.setup)).toEqual(['Main', 'SP2L v1.0', 'BLSH v1.1', 'BLSH v1.0'])
    expect(report.trades).toHaveLength(TRADES.length)
  })
})
