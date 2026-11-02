import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { ROOT, sourceFilesUnder } from '../../../shared/source-files.ts'
import { ACCOUNT_ID, day, plan, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'
import { StatsRefused } from './rows.ts'
import type { Pair } from './versus.ts'

/**
 * **«مکانیکی در برابر من» — his SIM rows beside the mechanical player's, never merged** (SIM-4's WHY, SIM-D4, D-882; the
 * owner's ruling Q3; D-907). The days are those the player placed a plan on; each side is read and checked alone; his own
 * cells are the same with the player beside him as without. Red-proofs, each against this file alone: his trades of a
 * day the player did not play counted; the actors not checked (the player's rows read as his).
 */
const TWIN_ID = '7d1b2c3e-0000-4000-8000-0000000000aa'
const [D1, D2, D3, D4] = ['2026-10-20', '2026-10-21', '2026-10-22', '2026-10-27']
const HIS = { mode: 'SIM' } as const
const ITS = { account_id: TWIN_ID, mode: 'SIM', actor: 'MECHANICAL' } as const
const SIM_ACCOUNT = { account_id: ACCOUNT_ID, mode: 'SIM', currency: 'USD' } as const
const TWIN_ACCOUNT = { account_id: TWIN_ID, mode: 'SIM', currency: 'USD' } as const

const mine = tables({
  days: [D1, D2, D3].map((one) => day(one, HIS)),
  trades: [
    ...[0, 1, 2].map((index) => trade(D1, `09:0${String(index)}`, { ...HIS, net: '3.00', r: '0.30' })),
    ...[0, 1, 2].map((index) => trade(D2, `09:0${String(index)}`, { ...HIS, net: '-1.00', r: '-0.10' })),
    trade(D3, '09:00', { ...HIS, net: '50.00', r: '5.00' }),
  ],
})
const player = tables({
  days: [D1, D2, D4].map((one) => day(one, ITS)),
  plans: [plan(D1, ITS), plan(D2, ITS), plan(D4, ITS)],
  trades: [trade(D1, '09:30', { ...ITS, net: '4.71', r: '1.00' }), trade(D2, '09:30', { ...ITS, net: '-4.71', r: '-1.00' }), trade(D4, '09:30', { ...ITS, net: '9.42', r: '2.00' })],
})
const pair: Pair = { mine: { account: SIM_ACCOUNT, tables: mine }, player: { account: TWIN_ACCOUNT, tables: player } }
const scope = { account: SIM_ACCOUNT, from: D1, to: D3 }

describe('«مکانیکی در برابر من»', () => {
  it('compares only the days the player placed a plan on, his closed trades beside its — money first', () => {
    expect(statsOf(mine, scope, pair).versus).toEqual({
      days_n: 2,
      mine: { n: 6, sum: { net_minor: 600, r_hundredths: 60, r_n: 6 }, per_trade: { net_minor: 100, r_hundredths: 10, r_n: 6 } },
      player: { n: 2, sum: { net_minor: 0, r_hundredths: 0, r_n: 2 }, per_trade: { net_minor: 0, r_hundredths: 0, r_n: 2 } },
    })
  })

  it('leaves his own figures exactly as they are without the player — and is null with no pair', () => {
    const { versus, ...his } = statsOf(mine, scope, pair)
    const { versus: none, ...alone } = statsOf(mine, scope)
    expect(versus).not.toBeNull()
    expect(none).toBeNull()
    expect(his).toEqual(alone)
  })

  it('refuses a pair whose sides are not his OWNER rows and the player’s MECHANICAL rows, in SIM', () => {
    expect(() => statsOf(mine, scope, { mine: pair.player, player: pair.mine })).toThrow(StatsRefused)
    const merged = tables({ days: [day(D1, HIS), day(D1, ITS)] })
    expect(() => statsOf(mine, scope, { ...pair, player: { account: TWIN_ACCOUNT, tables: merged } })).toThrow(StatsRefused)
    const work = tables({ days: [day(D1, { account_id: TWIN_ID, actor: 'MECHANICAL' })] })
    expect(() => statsOf(mine, scope, { ...pair, player: { account: { ...TWIN_ACCOUNT, mode: 'WORK' }, tables: work } })).toThrow(StatsRefused)
  })

  it('is the only part of the report that reads the player’s rows (scope-warden’s guard)', () => {
    const code = (file: string): string => readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    const files = sourceFilesUnder('server/domain/stats').filter((file) => !file.endsWith('.test.ts'))
    expect(files.filter((file) => code(file).includes("from './versus.ts'"))).toEqual(['server/domain/stats/report.ts'])
    const lines = code('server/domain/stats/report.ts').split('\n').filter((line) => /\bpair\b/.test(line)).map((line) => line.trim())
    expect(lines).toEqual([
      'export function statsOf(tables: readonly Table[], scope: StatsScope, pair: Pair | null = null): StatsReport {',
      'versus: pair === null ? null : versusOf(pair, from, to),',
    ])
  })
})
