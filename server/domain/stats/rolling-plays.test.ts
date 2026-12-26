import { describe, expect, it } from 'vitest'

import { ACCOUNT, day, plan, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

/**
 * **Rolling expectancy and the per-play rows** (STATS-1C A3, A4; D-986), from datasets as the CSV holds them. Red-proofs,
 * each against this file alone: a window that starts before it is full; an unknown R read as 0 in a window; the
 * never-tagged trades dropped from the plays.
 */
const D1 = '2026-10-20'
const D2 = '2026-10-21'
const scope = { account: ACCOUNT, from: D1, to: D2 }
const hhmm = (index: number): string => `${String(9 + Math.floor(index / 6)).padStart(2, '0')}:${String((index % 6) * 10).padStart(2, '0')}`

describe('rolling expectancy', () => {
  it('starts at the window’s own trade, each point the mean of the window ending there — R over the ones with an R', () => {
    // 22 trades in close order: +1.00 (+0.10R) each, but the 21st has no R and the 22nd loses −20.00 (−2.00R).
    const trades = Array.from({ length: 22 }, (_, index) => trade(D1, hhmm(index), index === 20 ? { net: '1.00' } : index === 21 ? { net: '-20.00', r: '-2.00' } : { net: '1.00', r: '0.10' }))
    const report = statsOf(tables({ days: [day(D1)], trades }), scope)
    expect(report.rolling.w50).toEqual([])
    expect(report.rolling.w20.map((point) => point.k)).toEqual([20, 21, 22])
    expect(report.rolling.w20[0]).toEqual({ k: 20, day: D1, mean: { net_minor: 100, r_hundredths: 10, r_n: 20 } })
    expect(report.rolling.w20[1]?.mean).toEqual({ net_minor: 100, r_hundredths: 10, r_n: 19 })
    // trades 3–22: 18 × 1.00 + 1.00 − 20.00 = −1.00 ÷ 20 = −0.05; R 18 × 0.10 − 2.00 = −0.20 ÷ 19 = −0.0105 → −0.01.
    expect(report.rolling.w20[2]?.mean).toEqual({ net_minor: -5, r_hundredths: -1, r_n: 19 })
  })
})

describe('per play', () => {
  const blsh = (version: string) => ({ setup: `BLSH v${version}`, setup_name: 'BLSH', setup_version: version })

  it('has a row for every play by NAME, «Main» and the never-tagged — their n adding up to the closed trades (PLAY-1A, D-991)', () => {
    const trades = [
      trade(D1, '09:00', { net: '9.42', r: '2.00', ...blsh('1.0') }),
      trade(D1, '09:30', { net: '-4.71', r: '-1.00', ...blsh('1.0') }),
      trade(D1, '09:45', { net: '2.35', r: '0.50', ...blsh('1.1') }),
      trade(D1, '10:00', { net: '4.71', r: '1.00', setup: 'Main', setup_name: 'Main' }),
      trade(D2, '09:00', { net: '-4.71' }),
      trade(D2, '09:30', { net: '2.35', r: '0.50' }),
      trade(D2, '10:00', { state: 'open', closed_at: null, closed_day: null, setup: 'SP2L v1.1', setup_name: 'SP2L', setup_version: '1.1' }),
    ]
    const report = statsOf(tables({ days: [day(D1), day(D2)], trades }), scope)
    // By net, the most first; the never-tagged last. BLSH's two versions are ONE play: 9.42 − 4.71 + 2.35 = +7.06.
    expect(report.plays.map((row) => [row.play, row.n, row.wins_n, row.win_bp, row.total.net_minor])).toEqual([
      ['BLSH', 3, 2, 6_667, 706],
      ['Main', 1, 1, 10_000, 471],
      [null, 2, 1, 5_000, -236],
    ])
    expect(report.plays.reduce((total, row) => total + row.n, 0)).toBe(report.closed_n)
    expect(report.plays.at(-1)?.expectancy).toMatchObject({ n: 2, net_minor: -118, r_hundredths: 50, r_n: 1, r_unknown_n: 1 })
  })

  it('draws a named play’s versions under it, adding up to it — and none under «Main» or the never-tagged', () => {
    const trades = [
      trade(D1, '09:00', { net: '9.42', r: '2.00', ...blsh('1.0') }),
      trade(D1, '09:30', { net: '-4.71', r: '-1.00', ...blsh('1.0') }),
      trade(D1, '09:45', { net: '2.35', r: '0.50', ...blsh('1.1') }),
      trade(D1, '10:00', { net: '4.71', r: '1.00', setup: 'Main', setup_name: 'Main' }),
      trade(D2, '09:00', { net: '-4.71' }),
    ]
    const [play, none, never] = statsOf(tables({ days: [day(D1), day(D2)], trades }), scope).plays
    expect(play?.versions.map((row) => [row.version, row.n, row.wins_n, row.total.net_minor])).toEqual([['1.0', 2, 1, 471], ['1.1', 1, 1, 235]])
    expect(play?.versions.reduce((total, row) => total + row.n, 0)).toBe(play?.n)
    expect(play?.versions[0]?.expectancy).toMatchObject({ n: 2, net_minor: 236, r_hundredths: 50, r_n: 2, r_unknown_n: 0 })
    expect([none?.versions, never?.versions]).toEqual([[], []])
  })
})

describe('a play’s name, as the table compares it (data-integrity-reviewer m1)', () => {
  it('groups PLAY-1 and Play-1 as one play, under the spelling met first', () => {
    const trades = [
      trade(D1, '09:00', { net: '9.42', r: '2.00', setup: 'PLAY-1 v1', setup_name: 'PLAY-1', setup_version: '1' }),
      trade(D1, '09:30', { net: '-4.71', r: '-1.00', setup: 'Play-1 v2', setup_name: 'Play-1', setup_version: '2' }),
    ]
    const plays = statsOf(tables({ days: [day(D1)], trades }), scope).plays
    expect(plays.map((row) => [row.play, row.n, row.versions.map((version) => version.version)])).toEqual([['PLAY-1', 2, ['1', '2']]])
  })
})

/**
 * **The missed plans per play — hypothetical** (PLAY-1A 1.4, D-994). Red-proofs, each against this file alone: a NEITHER
 * counted in the R mean as 0; a missed plan of another range counted; the win rate over every verdict, not target + stop. D-1248: a
 * two-target plan's −1 in the mean; the plan dropped from n; two targets read from `target2`, which an undefined symbol leaves empty.
 */
describe('missed plans per play', () => {
  const play1 = { setup_name: 'PLAY-1', setup_version: '1' }
  const missed = (verdict: string | null, hypo_r: string | null, cells: Record<string, string | null> = play1) =>
    plan(D1, { missed_at: `${D1}T07:00:00Z`, state: 'missed', hypo_outcome: verdict, hypo_r, ...cells })

  it('counts each verdict, the win rate over target and stop, and the mean of the R’s it has — never a NEITHER as 0', () => {
    const plans = [
      missed('TARGET', '2.00'), missed('TARGET', '1.50'), missed('STOP', '-1.00'), missed('NEITHER', null), missed('AMBIGUOUS', null), missed(null, null),
      missed('STOP', '-1.00', { setup_name: 'T-3ID', setup_version: '0.1' }),
      missed('TARGET', '2.00', { setup_name: null, setup_version: null }),
      plan(D1, { ...play1, hypo_outcome: null }), // not missed: never counted
      plan(D2, { ...play1, missed_at: `${D2}T07:00:00Z`, hypo_outcome: 'TARGET', hypo_r: '2.00' }), // another range
    ]
    const rows = statsOf(tables({ days: [day(D1)], plans }), { account: ACCOUNT, from: D1, to: D1 }).missed_plays
    expect(rows.map((row) => [row.play, row.n])).toEqual([['PLAY-1', 6], ['T-3ID', 1], [null, 1]])
    // (2.00 + 1.50 − 1.00) ÷ 3 = 0.8333 → 0.83; the win rate 2 of 3 decided.
    expect(rows[0]).toMatchObject({ target_n: 2, stop_n: 1, neither_n: 1, ambiguous_n: 1, unread_n: 1, win_bp: 6_667, r_n: 3, r_mean_hundredths: 83 })
    expect(rows[0]?.r_low_hundredths).not.toBeNull()
    expect(rows[0]?.versions.map((row) => [row.version, row.n])).toEqual([['1', 6]])
    expect(rows[1]).toMatchObject({ win_bp: 0, r_n: 1, r_mean_hundredths: -100, r_low_hundredths: null, versions: [{ version: '0.1', n: 1 }] })
    expect(rows[2]?.versions).toEqual([])
    expect(rows.reduce((total, row) => total + row.n, 0)).toBe(statsOf(tables({ days: [day(D1)], plans }), { account: ACCOUNT, from: D1, to: D1 }).missed.n)
  })

  it('holds no R of a two-target plan in the mean, its −1 included — the plan and its verdict stay counted (D-1248)', () => {
    const two = { ...play1, target2: '3380.00', part1_lots: '0.09' }
    const one = [missed('TARGET', '2.00'), missed('STOP', '-1.00')]
    const of = (plans: ReturnType<typeof missed>[]) => statsOf(tables({ days: [day(D1)], plans }), { account: ACCOUNT, from: D1, to: D1 }).missed_plays[0]
    const mixed = of([...one, missed('STOP', '-1.00', two), missed('STOP', '-1.00', { ...two, target2: null }), missed('TARGET', null, two)])
    expect(mixed).toMatchObject({ n: 5, target_n: 2, stop_n: 3, r_n: 2, r_mean_hundredths: 50, versions: [{ version: '1', n: 5, r_n: 2, r_mean_hundredths: 50 }] })
    const alone = of(one)
    expect([mixed?.r_low_hundredths, mixed?.r_high_hundredths]).toEqual([alone?.r_low_hundredths, alone?.r_high_hundredths])
    expect(of([missed('STOP', '-1.00', two)])).toMatchObject({ n: 1, stop_n: 1, win_bp: 0, r_n: 0, r_mean_hundredths: null })
  })

  it('has no win rate and no mean with nothing decided — counted, never a 0', () => {
    const rows = statsOf(tables({ days: [day(D1)], plans: [missed('NEITHER', null), missed(null, null)] }), { account: ACCOUNT, from: D1, to: D1 }).missed_plays
    expect(rows).toEqual([{ play: 'PLAY-1', n: 2, target_n: 0, stop_n: 0, neither_n: 1, ambiguous_n: 0, unread_n: 1, win_bp: null, r_n: 0, r_mean_hundredths: null, r_low_hundredths: null, r_high_hundredths: null, versions: [
      { version: '1', n: 2, target_n: 0, stop_n: 0, neither_n: 1, ambiguous_n: 0, unread_n: 1, win_bp: null, r_n: 0, r_mean_hundredths: null, r_low_hundredths: null, r_high_hundredths: null },
    ] }])
  })
})
