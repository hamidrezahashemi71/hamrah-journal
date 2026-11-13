import { describe, expect, it } from 'vitest'

import type { OutcomePart } from '../../../shared/schemas/stats-layout.ts'
import { ACCOUNT, day, tables, trade } from '../../test-support/stats-tables.ts'
import { statsOf } from './report.ts'

/**
 * **The outcome split and the win rate** (STATS-1C B3, his Q4; D-987). Every combination of the four facts lands in
 * exactly one part, in the order outside plan → exit before target → breakeven → win → loss. Red-proofs, each against
 * this file alone: the precedence swapped; breakeven as net 0 only; the win rate taken from the win part.
 */
const D1 = '2026-10-20'
const scope = { account: ACCOUNT, from: D1, to: D1 }
const reportOf = (trades: readonly Record<string, string | null>[]) => statsOf(tables({ days: [day(D1)], trades }), scope)

const OUTSIDE = ['Y', 'N', null] as const
const TAGS = ['EXITED_EARLY', 'CHASED', null] as const
/** One close by «سر به سر»; a partial then «سر به سر»; MetaTrader's stop with no reason of his; no reason read. */
const CLOSES = [
  { exit_why: 'BE_STOP', exit_reason: 'STOP' },
  { exit_why: 'PARTIAL BE_STOP', exit_reason: 'OTHER STOP' },
  { exit_why: '-', exit_reason: 'STOP' },
  { exit_why: '-', exit_reason: '-' },
] as const
const NETS = ['4.71', '0.00', '-0.12'] as const

/** The rule, written apart from the code: the first that holds. */
function expected(outside: string | null, tag: string | null, closes: (typeof CLOSES)[number], net: string): OutcomePart {
  if (outside === 'Y') return 'outside_plan'
  if (tag === 'EXITED_EARLY') return 'early_exit'
  if (net === '0.00' || closes.exit_why === 'BE_STOP') return 'breakeven'
  return net.startsWith('-') ? 'loss' : 'win'
}

describe('the outcome split', () => {
  it('puts every combination in exactly one part, by the order the owner ruled', () => {
    for (const outside of OUTSIDE) for (const tag of TAGS) for (const closes of CLOSES) for (const net of NETS) {
      const parts = reportOf([trade(D1, '09:00', { net, r: net, setup_outside: outside, mistake_tags: tag, ...closes })]).outcomes.parts
      const holding = parts.filter((part) => part.n === 1).map((part) => part.part)
      expect(holding, JSON.stringify({ outside, tag, closes, net })).toEqual([expected(outside, tag, closes, net)])
      expect(parts.reduce((total, part) => total + part.n, 0)).toBe(1)
    }
  })

  it('keeps a breakeven trade’s real R in the expectancy, and gives the shares of the whole', () => {
    const report = reportOf([
      trade(D1, '09:00', { net: '-0.12', r: '-0.03', exit_why: 'BE_STOP', exit_reason: 'STOP' }),
      trade(D1, '09:10', { net: '9.42', r: '2.00', exit_why: 'TARGET', exit_reason: 'TARGET' }),
    ])
    expect(report.outcomes).toEqual({
      n: 2,
      parts: [
        { part: 'win', n: 1, share_bp: 5000 }, { part: 'loss', n: 0, share_bp: 0 }, { part: 'breakeven', n: 1, share_bp: 5000 },
        { part: 'early_exit', n: 0, share_bp: 0 }, { part: 'outside_plan', n: 0, share_bp: 0 },
      ],
    })
    // (−0.03 + 2.00) ÷ 2 = 0.985 → 0.99: the breakeven's own −0.03R is in the mean, not a 0.
    expect(report.expectancy).toMatchObject({ n: 2, net_minor: 465, r_hundredths: 99, r_n: 2 })
  })
})

describe('the win rate', () => {
  it('is net > 0 over every closed trade, whatever its part — not the win part’s share', () => {
    const report = reportOf([
      trade(D1, '09:00', { net: '9.42', setup_outside: 'Y' }),
      trade(D1, '09:10', { net: '4.71', mistake_tags: 'EXITED_EARLY' }),
      trade(D1, '09:20', { net: '-4.71' }),
      trade(D1, '09:30', { net: '2.00' }),
    ])
    expect(report.win_rate).toEqual({ n: 4, wins_n: 3, bp: 7500 })
    expect(report.outcomes.parts.find((part) => part.part === 'win')).toEqual({ part: 'win', n: 1, share_bp: 2500 })
    expect(reportOf([]).win_rate).toEqual({ n: 0, wins_n: 0, bp: null })
  })
})
