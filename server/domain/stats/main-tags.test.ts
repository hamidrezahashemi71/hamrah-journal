import { describe, expect, it } from 'vitest'

import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

/**
 * **«Main» by his own tags** (HOUG-1 item 8, D-1027), from datasets as the CSV holds them (`tags` one per line). Red-proofs,
 * against this file alone: the built-in told by its name alone — the setup he named "Main" v1 joined its rows; `playKey`
 * by the name alone — the per-play table summed the two.
 */
const D1 = '2026-11-19'
const scope = { account: ACCOUNT, from: D1, to: D1 }
const MAIN = { setup: 'Main', setup_name: 'Main' }

describe('«Main» by his own tags', () => {
  it('has a row per tag and one for the untagged — overlapping, by net, the untagged last — and only the built-in play', () => {
    const trades = [
      trade(D1, '09:00', { net: '9.42', r: '2.00', ...MAIN, tags: 'رسیدن با کندل قوی\nخارج از سیگنال' }),
      trade(D1, '09:30', { net: '-4.71', r: '-1.00', ...MAIN, tags: 'خارج از سیگنال' }),
      trade(D1, '09:45', { net: '2.35', r: '0.50', ...MAIN }),
      trade(D1, '10:00', { net: '-4.71', r: '-1.00', setup: 'Main v1', setup_name: 'Main', setup_version: '1', tags: 'خارج از سیگنال' }),
      trade(D1, '10:15', { net: '4.71', r: '1.00', setup: 'PLAY-1 v1', setup_name: 'PLAY-1', setup_version: '1', tags: 'رسیدن با کندل قوی' }),
      trade(D1, '10:30', { state: 'open', closed_at: null, closed_day: null, ...MAIN, tags: 'خارج از سیگنال' }),
    ]
    const report = statsOf(tables({ days: [day(D1)], trades }), scope)
    expect(report.main_tags.map((row) => [row.tag, row.n, row.wins_n, row.total.net_minor])).toEqual([
      ['رسیدن با کندل قوی', 1, 1, 942],
      ['خارج از سیگنال', 2, 1, 471],
      [null, 1, 1, 235],
    ])
    // Each row carries the expectancy's own figure — «نمونه کم است» under 20 is drawn from its n.
    expect(report.main_tags[1]?.expectancy).toMatchObject({ n: 2, net_minor: 236, r_hundredths: 50, r_n: 2 })
  })

  it('keeps a setup he named "Main" before HOUG-1 on a per-play row of its own — never summed with the built-in (D-1026)', () => {
    const trades = [
      trade(D1, '09:00', { net: '9.42', r: '2.00', ...MAIN }),
      trade(D1, '10:00', { net: '-4.71', r: '-1.00', setup: 'main v1', setup_name: 'main', setup_version: '1' }),
    ]
    const report = statsOf(tables({ days: [day(D1)], trades }), scope)
    expect(report.plays.map((row) => [row.play, row.n, row.total.net_minor, row.versions.map((version) => version.version)])).toEqual([
      ['Main', 1, 942, []],
      ['main', 1, -471, ['1']],
    ])
  })

  it('is empty with no closed trade of «Main»', () => {
    const report = statsOf(tables({ days: [day(D1)], trades: [trade(D1, '09:00', { net: '1.00', r: '0.10', setup: 'PLAY-1 v1', setup_name: 'PLAY-1', setup_version: '1' })] }), scope)
    expect(report.main_tags).toEqual([])
  })
})
